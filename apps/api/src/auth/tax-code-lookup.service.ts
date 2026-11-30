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
  source: 'MASOTHUE_COM' | 'VIETQR_TAX_REGISTRY';
  taxVerificationToken: string;
}

interface CacheEntry {
  result: Omit<TaxCodeLookupResult, 'taxVerificationToken'>;
  expiresAt: number;
}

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

function parseMasothueHtml(html: string, taxCode: string): { companyName: string; address: string } | null {
  // Bỏ qua nếu gặp trang chờ hoặc trang không có kết quả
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

  let address = '';
  const addrMatch = html.match(/<td[^>]*itemprop=["']address["'][^>]*>([\s\S]*?)<\/td>/i);
  if (addrMatch?.[1]) {
    address = decodeHtmlEntities(addrMatch[1].replace(/<[^>]+>/g, ''));
  }

  return { companyName, address };
}

@Injectable()
export class TaxCodeLookupService {
  private readonly logger = new Logger(TaxCodeLookupService.name);
  private readonly cache = new Map<string, CacheEntry>();
  private readonly rateHits = new Map<string, number[]>();

  private enforceIpRateLimit(sourceIp: string): void {
    const key = sourceIp || 'unknown';
    const now = Date.now();
    const windowMs = 60_000;
    const recent = (this.rateHits.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= 15) {
      throw new VnsgDomainException(
        HttpStatus.TOO_MANY_REQUESTS,
        'TAX_LOOKUP_RATE_LIMITED',
        'Bạn thao tác tra cứu mã số thuế quá nhanh. Vui lòng thử lại sau 60 giây.',
      );
    }
    recent.push(now);
    this.rateHits.set(key, recent);
  }

  public createVerificationToken(taxCode: string, companyName: string): string {
    const env = getVnsgEnv();
    const exp = Date.now() + 30 * 60 * 1000; // 30 phút
    const payload = Buffer.from(
      JSON.stringify({ taxCode: taxCode.trim(), companyName: companyName.trim(), exp }),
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
        'Mã số thuế chưa được kiểm tra hợp lệ. Vui lòng bấm nút Kiểm tra Mã số thuế.',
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
        'Chữ ký xác thực Mã số thuế không hợp lệ. Vui lòng bấm Kiểm tra lại.',
      );
    }

    let decoded: { taxCode?: string; companyName?: string; exp?: number };
    try {
      decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        taxCode?: string;
        companyName?: string;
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
        'Phiên kiểm tra Mã số thuế đã hết hạn (30 phút). Vui lòng bấm Kiểm tra lại.',
      );
    }

    if (decoded.taxCode !== expectedTaxCode.trim() || !decoded.companyName) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'TAX_VERIFICATION_MISMATCH',
        'Mã số thuế đã thay đổi sau khi kiểm tra. Vui lòng bấm nút Kiểm tra lại.',
      );
    }

    return { taxCode: decoded.taxCode, companyName: decoded.companyName };
  }

  public async lookupTaxCode(rawTaxCode: string, sourceIp = 'unknown'): Promise<TaxCodeLookupResult> {
    const taxCode = rawTaxCode.trim();
    if (!VNSG_TAX_CODE_REGEX.test(taxCode)) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_TAX_CODE_FORMAT',
        'Mã số thuế doanh nghiệp không đúng định dạng (yêu cầu 10 chữ số hoặc 10 số-3 số chi nhánh, VD: 0312345678).',
      );
    }

    this.enforceIpRateLimit(sourceIp);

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

    // Nguồn 1: Tra cứu trực tiếp từ https://masothue.com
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
          const base = {
            verified: true as const,
            taxCode,
            companyName: parsed.companyName,
            address: parsed.address,
            source: 'MASOTHUE_COM' as const,
          };
          this.cache.set(taxCode, { result: base, expiresAt: Date.now() + 10 * 60_000 });
          return {
            ...base,
            taxVerificationToken: this.createVerificationToken(taxCode, parsed.companyName),
          };
        }
      }
    } catch (err) {
      this.logger.warn(
        `Tra cứu trực tiếp masothue.com tạm gián đoạn (${err instanceof Error ? err.message : String(err)}), chuyển sang cổng dự phòng Tổng cục Thuế.`,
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
          data?: { id?: string; name?: string; address?: string } | null;
        };
        if (json.code === '00' && json.data?.name) {
          const companyName = json.data.name.trim();
          const address = (json.data.address ?? '').trim();
          const base = {
            verified: true as const,
            taxCode,
            companyName,
            address,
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
      this.logger.warn(
        `Tra cứu dự phòng VietQR Business API gặp lỗi: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    throw new VnsgDomainException(
      HttpStatus.NOT_FOUND,
      'TAX_CODE_NOT_FOUND',
      `Không tìm thấy doanh nghiệp hợp lệ cho Mã số thuế "${taxCode}" trên masothue.com. Vui lòng nhập chính xác mã số thuế doanh nghiệp đang hoạt động.`,
    );
  }
}
