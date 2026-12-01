import crypto from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { VNSG_TAX_CODE_REGEX } from '@valuos/shared-types';
import { getVnsgEnv } from '../config/env';
import { VnsgDomainException } from '../common/envelope';

export interface TaxCodeLookupResult {
  verified: true;
  taxCode: string;
  companyName: string;
  address: string;
  sectorMatched: true;
  sectorEvidence: string;
  source: 'MASOTHUE_COM' | 'VIETQR_TAX_REGISTRY';
  taxVerificationToken: string;
}

interface CacheEntry {
  result: Omit<TaxCodeLookupResult, 'taxVerificationToken'>;
  expiresAt: number;
}

interface ParsedMasothueEntity {
  companyName: string;
  internationalName: string;
  address: string;
  statusText: string;
  businessLinesText: string;
}

export const VALUATION_TAX_REJECT_MESSAGE =
  'Mã số thuế hiện tại không chính xác hoặc Tổ chức này không hoạt động trong lĩnh vực Thẩm định giá, vui lòng kiểm tra lại.';

const COOLDOWN_MS = 15_000;

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeVietnameseText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Kiểm tra doanh nghiệp có hoạt động trong lĩnh vực Thẩm định giá hay không:
 * - Không bị ngừng hoạt động / giải thể / đóng MST
 * - Tên pháp lý / tên quốc tế hoặc danh mục ngành nghề kinh doanh trên masothue.com
 *   chứa minh chứng hoạt động Thẩm định giá (VD: Thẩm định giá, Định giá tài sản/BĐS/DN, Valuation, Appraisal)
 */
export function evaluateValuationSectorEligibility(input: {
  companyName: string;
  internationalName?: string;
  shortName?: string;
  statusText?: string;
  businessLinesText?: string;
}): { eligible: boolean; evidence: string } {
  const normStatus = normalizeVietnameseText(input.statusText ?? '');
  if (
    normStatus &&
    /(ngung hoat dong|da giai the|dong ma so thue|tam ngung|bo dia chi kinh doanh|cuong che)/.test(
      normStatus,
    )
  ) {
    return { eligible: false, evidence: 'Trạng thái doanh nghiệp không còn hoạt động' };
  }

  const normNames = normalizeVietnameseText(
    `${input.companyName} ${input.internationalName ?? ''} ${input.shortName ?? ''}`,
  );
  const nameValuationRegex =
    /(tham\s*dinh\s*gia|\bdinh\s*gia\b|\bvaluation\b|\bappraisal\b|\bappraiser\b)/;

  if (nameValuationRegex.test(normNames)) {
    return {
      eligible: true,
      evidence: 'Tên pháp lý doanh nghiệp thuộc lĩnh vực Thẩm định giá',
    };
  }

  const normLines = normalizeVietnameseText(input.businessLinesText ?? '');
  const lineValuationRegex =
    /(tham\s*dinh\s*gia|dinh\s*gia\s*(tai\s*san|bat\s*dong\s*san|doanh\s*nghiep|thuong\s*hieu|co\s*phieu|dat|nha|may\s*moc)?|\bvaluation\b|\bappraisal\b)/;

  if (normLines && lineValuationRegex.test(normLines)) {
    return {
      eligible: true,
      evidence: 'Ngành nghề kinh doanh đăng ký hoạt động Thẩm định giá',
    };
  }

  return { eligible: false, evidence: 'Không có minh chứng ngành nghề Thẩm định giá' };
}

function parseMasothueHtml(html: string, taxCode: string): ParsedMasothueEntity | null {
  if (
    !html ||
    html.includes('cf-browser-verification') ||
    html.includes('Just a moment...') ||
    !html.includes(taxCode)
  ) {
    return null;
  }

  let companyName = '';
  const namePatterns = [
    /<th[^>]*itemprop=["']name["'][^>]*>([\s\S]*?)<\/th>/i,
    /<span[^>]*class=["'][^"']*copy[^"']*["'][^>]*>([\s\S]*?)<\/span>/i,
    /<h1[^>]*class=["'][^"']*h1[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i,
    /<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i,
    /<title>([\s\S]*?)<\/title>/i,
  ];

  for (const re of namePatterns) {
    const match = html.match(re);
    if (!match?.[1]) continue;
    const cleaned = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ''))
      .replace(new RegExp(`^${taxCode}\\s*[-–:|]\\s*`, 'i'), '')
      .replace(/\s*[-–|]\s*MaSoThue.*$/i, '')
      .replace(/\s*[-–|]\s*Tra cứu mã số thuế.*$/i, '')
      .replace(/\s*[-–|]\s*Mã số thuế.*$/i, '')
      .trim();

    if (
      cleaned.length >= 4 &&
      !/^tra cứu|^tìm kiếm|^masothue|^không tìm thấy/i.test(cleaned)
    ) {
      companyName = cleaned;
      break;
    }
  }

  if (!companyName) return null;

  const intlMatch = html.match(
    /itemprop=["']alternateName["'][^>]*>([\s\S]*?)<\/(?:td|span)>/i,
  );
  const internationalName = intlMatch?.[1]
    ? decodeHtmlEntities(intlMatch[1].replace(/<[^>]+>/g, ''))
    : '';

  const addrMatch = html.match(/<td[^>]*itemprop=["']address["'][^>]*>([\s\S]*?)<\/td>/i);
  const address = addrMatch?.[1]
    ? decodeHtmlEntities(addrMatch[1].replace(/<[^>]+>/g, ''))
    : '';

  const statusMatch = html.match(
    /Tình trạng[\s\S]{0,200}?<td[^>]*>([\s\S]*?)<\/td>/i,
  );
  const statusText = statusMatch?.[1]
    ? decodeHtmlEntities(statusMatch[1].replace(/<[^>]+>/g, ''))
    : '';

  // Trích xuất toàn bộ khối bảng Ngành nghề kinh doanh trên masothue.com
  const sectorSectionMatch = html.match(
    /Ngành nghề kinh doanh[\s\S]*?<table[^>]*>([\s\S]*?)<\/table>/i,
  );
  const businessLinesText = sectorSectionMatch?.[1]
    ? decodeHtmlEntities(sectorSectionMatch[1].replace(/<[^>]+>/g, ' '))
    : '';

  return {
    companyName,
    internationalName,
    address,
    statusText,
    businessLinesText,
  };
}

@Injectable()
export class TaxCodeLookupService {
  private readonly logger = new Logger(TaxCodeLookupService.name);
  private readonly cache = new Map<string, CacheEntry>();
  private readonly lastLookupByIp = new Map<string, number>();

  private enforce15sCooldown(sourceIp: string): void {
    const key = sourceIp || 'unknown';
    const now = Date.now();
    const last = this.lastLookupByIp.get(key) ?? 0;
    const elapsed = now - last;
    if (last > 0 && elapsed < COOLDOWN_MS) {
      const retryAfterSeconds = Math.max(1, Math.ceil((COOLDOWN_MS - elapsed) / 1000));
      throw new VnsgDomainException(
        HttpStatus.TOO_MANY_REQUESTS,
        'TAX_LOOKUP_COOLDOWN',
        `Mỗi lần kiểm tra Mã số thuế cách nhau 15 giây. Vui lòng chờ ${retryAfterSeconds} giây nữa.`,
        undefined,
        { retryAfterSeconds },
      );
    }
    this.lastLookupByIp.set(key, now);
  }

  public createVerificationToken(taxCode: string, companyName: string): string {
    const env = getVnsgEnv();
    const exp = Date.now() + 30 * 60 * 1000;
    const payload = Buffer.from(
      JSON.stringify({
        taxCode: taxCode.trim(),
        companyName: companyName.trim(),
        sectorVerified: true,
        exp,
      }),
      'utf8',
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', env.VNSG_JWT_SECRET)
      .update(`vnsg-tax-verify:${payload}`, 'utf8')
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  public verifyTokenOrThrow(token: string, expectedTaxCode: string): { taxCode: string; companyName: string } {
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'TAX_VERIFICATION_INVALID',
        'Mã số thuế chưa được kiểm tra hợp lệ. Vui lòng bấm nút Kiểm tra Mã số thuế TĐG.',
      );
    }
    const [payloadB64, presentedSig] = parts;
    const env = getVnsgEnv();
    const expectedSig = crypto
      .createHmac('sha256', env.VNSG_JWT_SECRET)
      .update(`vnsg-tax-verify:${payloadB64}`, 'utf8')
      .digest('base64url');

    const bufA = Buffer.from(presentedSig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'TAX_VERIFICATION_INVALID',
        'Chữ ký xác thực Mã số thuế không hợp lệ. Vui lòng kiểm tra lại Mã số thuế TĐG.',
      );
    }

    let decoded: { taxCode?: string; companyName?: string; sectorVerified?: boolean; exp?: number };
    try {
      decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        taxCode?: string;
        companyName?: string;
        sectorVerified?: boolean;
        exp?: number;
      };
    } catch {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'TAX_VERIFICATION_INVALID',
        'Dữ liệu xác thực Mã số thuế bị hỏng.',
      );
    }

    if (!decoded.exp || decoded.exp < Date.now()) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'TAX_VERIFICATION_EXPIRED',
        'Phiên kiểm tra Mã số thuế đã hết hạn (30 phút). Vui lòng mở khóa và bấm Kiểm tra lại.',
      );
    }

    if (!decoded.sectorVerified || decoded.taxCode !== expectedTaxCode.trim() || !decoded.companyName) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'TAX_VERIFICATION_MISMATCH',
        'Mã số thuế đã bị thay đổi hoặc chưa xác thực ngành Thẩm định giá. Vui lòng kiểm tra lại.',
      );
    }

    return { taxCode: decoded.taxCode, companyName: decoded.companyName };
  }

  public async lookupTaxCode(rawTaxCode: string, sourceIp = 'unknown'): Promise<TaxCodeLookupResult> {
    this.enforce15sCooldown(sourceIp);

    const taxCode = rawTaxCode.trim();
    if (!VNSG_TAX_CODE_REGEX.test(taxCode)) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'TAX_CODE_INVALID_OR_NON_VALUATION',
        VALUATION_TAX_REJECT_MESSAGE,
      );
    }

    const cached = this.cache.get(taxCode);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.result,
        taxVerificationToken: this.createVerificationToken(
          cached.result.taxCode,
          cached.result.companyName,
        ),
      };
    }

    // Nguồn 1: Tra cứu trực tiếp từ https://masothue.com (có đầy đủ bảng ngành nghề kinh doanh)
    let masothueMatchedNonValuation = false;
    try {
      const masothueRes = await fetch(
        `https://masothue.com/Search/?q=${encodeURIComponent(taxCode)}&type=auto`,
        {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
          },
          signal: AbortSignal.timeout(7000),
        },
      );

      if (masothueRes.ok) {
        const html = await masothueRes.text();
        const parsed = parseMasothueHtml(html, taxCode);
        if (parsed) {
          const check = evaluateValuationSectorEligibility({
            companyName: parsed.companyName,
            internationalName: parsed.internationalName,
            statusText: parsed.statusText,
            businessLinesText: parsed.businessLinesText,
          });
          if (!check.eligible) {
            masothueMatchedNonValuation = true;
          } else {
            const base = {
              verified: true as const,
              taxCode,
              companyName: parsed.companyName,
              address: parsed.address,
              sectorMatched: true as const,
              sectorEvidence: check.evidence,
              source: 'MASOTHUE_COM' as const,
            };
            this.cache.set(taxCode, { result: base, expiresAt: Date.now() + 10 * 60_000 });
            return {
              ...base,
              taxVerificationToken: this.createVerificationToken(taxCode, parsed.companyName),
            };
          }
        }
      }
    } catch (err) {
      this.logger.warn(
        `Tra cứu masothue.com tạm gián đoạn (${err instanceof Error ? err.message : String(err)}), chuyển sang cổng dự phòng.`,
      );
    }

    if (masothueMatchedNonValuation) {
      throw new VnsgDomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'TAX_CODE_INVALID_OR_NON_VALUATION',
        VALUATION_TAX_REJECT_MESSAGE,
      );
    }

    // Nguồn 2 (Dự phòng chính thống từ Cổng Thông tin Doanh nghiệp Quốc gia / VietQR Business API)
    try {
      const vietQrRes = await fetch(
        `https://api.vietqr.io/v2/business/${encodeURIComponent(taxCode)}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(7000),
        },
      );

      if (vietQrRes.ok) {
        const json = (await vietQrRes.json()) as {
          code?: string;
          data?: {
            id?: string;
            name?: string;
            internationalName?: string;
            shortName?: string;
            address?: string;
          } | null;
        };
        if (json.code === '00' && json.data?.name) {
          const companyName = json.data.name.trim();
          const check = evaluateValuationSectorEligibility({
            companyName,
            internationalName: json.data.internationalName ?? '',
            shortName: json.data.shortName ?? '',
          });
          if (!check.eligible) {
            throw new VnsgDomainException(
              HttpStatus.UNPROCESSABLE_ENTITY,
              'TAX_CODE_INVALID_OR_NON_VALUATION',
              VALUATION_TAX_REJECT_MESSAGE,
            );
          }

          const base = {
            verified: true as const,
            taxCode,
            companyName,
            address: (json.data.address ?? '').trim(),
            sectorMatched: true as const,
            sectorEvidence: check.evidence,
            source: 'VIETQR_TAX_REGISTRY' as const,
          };
          this.cache.set(taxCode, { result: base, expiresAt: Date.now() + 10 * 60_000 });
          return {
            ...base,
            taxVerificationToken: this.createVerificationToken(taxCode, companyName),
          };
        }
      }
    } catch (err) {
      if (err instanceof VnsgDomainException) {
        throw err;
      }
      this.logger.warn(
        `Tra cứu dự phòng VietQR Business API gặp lỗi: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    throw new VnsgDomainException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'TAX_CODE_INVALID_OR_NON_VALUATION',
      VALUATION_TAX_REJECT_MESSAGE,
    );
  }
}
