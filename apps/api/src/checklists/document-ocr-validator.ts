import zlib from 'node:zlib';

export interface DocumentOcrValidationResult {
  valid: boolean;
  confidenceScore: number;
  detectedCategory: string;
  expectedCategory: string;
  rejectionReason?: string;
  extractedFields: Record<string, string>;
  autofillAddressFull?: string;
  autofillAreaM2?: string;
}

interface ChecklistRuleSpec {
  expectedLabel: string;
  requiredHints: RegExp[];
  crossMismatchRules: Array<{ label: string; pattern: RegExp }>;
}

export function normalizeVi(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Kiểm tra chữ ký byte nhị phân (Magic Bytes) chống giả mạo đuôi file (.exe đổi thành .pdf/.jpg)
 */
export function verifyFileMagicBytes(buffer: Buffer, mimeType: string, fileName: string): boolean {
  if (!buffer || buffer.length < 4) return false;
  const lowerName = fileName.toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (lowerMime.includes('pdf') || lowerName.endsWith('.pdf')) {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (lowerMime.includes('png') || lowerName.endsWith('.png')) {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (lowerMime.includes('jpeg') || lowerMime.includes('jpg') || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (lowerMime.includes('webp') || lowerName.endsWith('.webp')) {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (
    lowerMime.includes('wordprocessingml') ||
    lowerMime.includes('spreadsheetml') ||
    lowerName.endsWith('.docx') ||
    lowerName.endsWith('.xlsx')
  ) {
    return buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05);
  }
  if (lowerMime.startsWith('text/') || lowerName.endsWith('.txt') || lowerName.endsWith('.csv')) {
    // Chặn mã thực thi PE/ELF
    const isExe = buffer[0] === 0x4d && buffer[1] === 0x5a;
    const isElf = buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46;
    return !isExe && !isElf;
  }
  return false;
}

/**
 * Đọc text XML thật bên trong file ZIP/DOCX/XLSX bằng zlib có sẵn của Node.js
 */
export function extractTextFromZipXml(buffer: Buffer, entryPattern: RegExp): string {
  const chunks: string[] = [];
  let offset = 0;
  const len = buffer.length;

  while (offset + 30 < len) {
    // Local file header signature: 0x04034b50
    if (
      buffer[offset] === 0x50 &&
      buffer[offset + 1] === 0x4b &&
      buffer[offset + 2] === 0x03 &&
      buffer[offset + 3] === 0x04
    ) {
      const compressionMethod = buffer.readUInt16LE(offset + 8);
      const compressedSize = buffer.readUInt32LE(offset + 18);
      const fileNameLen = buffer.readUInt16LE(offset + 26);
      const extraLen = buffer.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const dataStart = nameStart + fileNameLen + extraLen;
      if (dataStart > len) break;

      const entryName = buffer.subarray(nameStart, nameStart + fileNameLen).toString('utf8');
      if (compressedSize > 0 && dataStart + compressedSize <= len && entryPattern.test(entryName)) {
        try {
          const rawData = buffer.subarray(dataStart, dataStart + compressedSize);
          const xmlStr =
            compressionMethod === 0
              ? rawData.toString('utf8')
              : compressionMethod === 8
                ? zlib.inflateRawSync(rawData).toString('utf8')
                : '';
          if (xmlStr) {
            chunks.push(xmlStr);
          }
        } catch {
          // Bỏ qua entry nén lỗi
        }
      }
      offset = compressedSize > 0 ? dataStart + compressedSize : dataStart + 1;
    } else {
      offset += 1;
    }
  }

  return chunks
    .join('\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Trích xuất text khả đọc từ tệp PDF / DOCX / TXT để xác thực chứng từ & OCR autofill
 */
export function extractRawTextFromBuffer(buffer: Buffer, mimeType: string, fileName: string): string {
  const lowerName = fileName.toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (lowerName.endsWith('.docx') || lowerMime.includes('wordprocessingml')) {
    return extractTextFromZipXml(buffer, /^word\/(document|header\d*|footer\d*)\.xml$/i);
  }
  if (lowerName.endsWith('.xlsx') || lowerMime.includes('spreadsheetml')) {
    return extractTextFromZipXml(buffer, /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/i);
  }
  if (lowerName.endsWith('.txt') || lowerName.endsWith('.csv') || lowerMime.startsWith('text/')) {
    return buffer.toString('utf8').slice(0, 30_000);
  }
  if (lowerName.endsWith('.pdf') || lowerMime.includes('pdf')) {
    // Trích text ASCII/UTF-8 trực tiếp từ các toán tử chuỗi trong PDF stream
    const raw = buffer.toString('latin1');
    const textMatches = raw.match(/\(([^()\\]{3,200})\)/g) ?? [];
    const plainTokens = textMatches
      .map((s) => s.slice(1, -1).replace(/[^\x20-\x7E\u00C0-\u024F\u1E00-\u1EFF]/g, ' '))
      .join(' ');
    const utf8Fallback = buffer
      .toString('utf8')
      .replace(/[^\x20-\x7E\u00C0-\u024F\u1E00-\u1EFF\n]/g, ' ')
      .replace(/\s+/g, ' ');
    return `${plainTokens} ${utf8Fallback.slice(0, 12000)}`.trim();
  }
  return '';
}

function getRuleForChecklistItem(itemCode: string, itemName: string): ChecklistRuleSpec {
  const code = itemCode.toUpperCase();

  if (code.includes('GCN') || code.includes('QSDD') || code.includes('SO_HONG')) {
    return {
      expectedLabel: 'Giấy chứng nhận QSDĐ & QSHNƠ (Sổ hồng / Sổ đỏ)',
      requiredHints: [
        /(giay\s*chung\s*nhan|quyen\s*su\s*dung\s*dat|so\s*hong|so\s*do|thua\s*dat|to\s*ban\s*do|gcn|qsdd|qshno|dien\s*tich\s*dat)/,
      ],
      crossMismatchRules: [
        { label: 'Giấy đăng ký / Đăng kiểm xe', pattern: /(bien\s*so\s*xe|so\s*khung|so\s*may|dang\s*kiem|cavet)/ },
        { label: 'Tờ khai Hải quan / CO-CQ', pattern: /(to\s*khai\s*hai\s*quan|certificate\s*of\s*origin|co\/cq)/ },
        { label: 'Hóa đơn tiện ích / Chứng từ không liên quan', pattern: /(hoa\s*don\s*tien\s*dien|tien\s*nuoc|cuoc\s*internet|selfie|avatar)/ },
      ],
    };
  }

  if (code.includes('QH_') || code.includes('QUY_HOACH')) {
    return {
      expectedLabel: 'Thông tin Quy hoạch / Chỉ giới đường đỏ',
      requiredHints: [
        /(quy\s*hoach|chi\s*gioi|duong\s*do|1\/500|1\/2000|mat\s*do\s*xay\s*dung|lo\s*gioi|qh[\s_-]?1)/,
      ],
      crossMismatchRules: [
        { label: 'Giấy đăng ký xe / Đăng kiểm', pattern: /(bien\s*so\s*xe|so\s*khung|so\s*may)/ },
        { label: 'Báo cáo tài chính', pattern: /(bang\s*can\s*doi\s*ke\s*toan|bao\s*cao\s*ket\s*qua\s*kinh\s*doanh)/ },
      ],
    };
  }

  if (code.includes('GPXD') || code.includes('HOANCONG')) {
    return {
      expectedLabel: 'Giấy phép xây dựng & Bản vẽ hoàn công',
      requiredHints: [
        /(giay\s*phep\s*xay\s*dung|hoan\s*cong|gpxd|ban\s*ve|dien\s*tich\s*san|so\s*tang|ket\s*cau)/,
      ],
      crossMismatchRules: [
        { label: 'Giấy đăng ký xe', pattern: /(bien\s*so\s*xe|so\s*khung|so\s*may)/ },
        { label: 'Hóa đơn tiền điện/nước', pattern: /(hoa\s*don\s*tien\s*dien|tien\s*nuoc)/ },
      ],
    };
  }

  if (code.includes('INVOICE') || code.includes('CO_CQ')) {
    return {
      expectedLabel: 'Hóa đơn GTGT & Chứng nhận xuất xứ CO/CQ',
      requiredHints: [/(hoa\s*don|gtgt|vat|invoice|co\s*cq|co\/cq|xuat\s*xu|chat\s*luong|may\s*moc|thiet\s*bi)/],
      crossMismatchRules: [
        { label: 'Sổ hồng / Giấy chứng nhận QSDĐ', pattern: /(quyen\s*su\s*dung\s*dat|thua\s*dat|to\s*ban\s*do)/ },
      ],
    };
  }

  if (code.includes('CUSTOMS') || code.includes('HAI_QUAN')) {
    return {
      expectedLabel: 'Tờ khai Hải quan nhập khẩu thiết bị',
      requiredHints: [/(hai\s*quan|to\s*khai|customs|nhap\s*khau|hs\s*code|bill\s*of\s*lading|cang\s*nhap)/],
      crossMismatchRules: [
        { label: 'Sổ hồng BĐS', pattern: /(quyen\s*su\s*dung\s*dat|thua\s*dat)/ },
      ],
    };
  }

  if (code.includes('CATALOG') || code.includes('TECH')) {
    return {
      expectedLabel: 'Catalogue thông số kỹ thuật & Nhật ký bảo trì',
      requiredHints: [/(catalogue|catalog|thong\s*so|ky\s*thuat|bao\s*tri|model|serial|cong\s*suat|spec)/],
      crossMismatchRules: [
        { label: 'Sổ hồng BĐS', pattern: /(quyen\s*su\s*dung\s*dat|thua\s*dat)/ },
      ],
    };
  }

  if (code.startsWith('VH_') || code.includes('REG_CERT') || code.includes('INSPECTION')) {
    return {
      expectedLabel: 'Giấy đăng ký phương tiện / Sổ đăng kiểm',
      requiredHints: [/(dang\s*ky\s*xe|dang\s*kiem|bien\s*so|so\s*khung|so\s*may|cavet|phuong\s*tien|o\s*to|xe\s*tai)/],
      crossMismatchRules: [
        { label: 'Sổ hồng BĐS', pattern: /(quyen\s*su\s*dung\s*dat|thua\s*dat|to\s*ban\s*do)/ },
      ],
    };
  }

  if (code.startsWith('ENT_') || code.includes('FIN_') || code.includes('ERC')) {
    return {
      expectedLabel: 'Giấy ĐKDN / Báo cáo tài chính kiểm toán',
      requiredHints: [
        /(dang\s*ky\s*doanh\s*nghiep|bao\s*cao\s*tai\s*chinh|kiem\s*toan|bctc|bang\s*can\s*doi|von\s*dieu\s*le|ma\s*so\s*thue|doanh\s*thu|erc)/,
      ],
      crossMismatchRules: [
        { label: 'Giấy đăng ký xe', pattern: /(bien\s*so\s*xe|so\s*khung|so\s*may)/ },
      ],
    };
  }

  if (code.startsWith('INT_') || code.includes('IP_') || code.includes('ROYALTY')) {
    return {
      expectedLabel: 'Văn bằng bảo hộ SHTT / Dữ liệu doanh thu thương hiệu',
      requiredHints: [
        /(so\s*huu\s*tri\s*tue|nhan\s*hieu|sang\s*che|ban\s*quyen|bang\s*doc\s*quyen|royalty|thuong\s*hieu|shtt)/,
      ],
      crossMismatchRules: [
        { label: 'Giấy đăng ký xe', pattern: /(bien\s*so\s*xe|so\s*khung)/ },
      ],
    };
  }

  // Fallback linh hoạt theo tên hạng mục của nhóm tài sản tùy chỉnh
  const normNameTokens = normalizeVi(itemName)
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const dynamicPattern =
    normNameTokens.length > 0
      ? new RegExp(normNameTokens.slice(0, 6).join('|'))
      : /(ho\s*so|chung\s*tu|hop\s*dong|bien\s*ban|phap\s*ly|tham\s*dinh)/;

  return {
    expectedLabel: itemName,
    requiredHints: [dynamicPattern, /(ho\s*so|chung\s*tu|hop\s*dong|giay\s*phep|bien\s*ban|phap\s*ly|hoa\s*don)/],
    crossMismatchRules: [
      { label: 'Tệp không liên quan nghiệp vụ (ảnh cá nhân / hóa đơn tiện ích)', pattern: /(selfie|meme|screenshot_game|hoa\s*don\s*tien\s*dien)/ },
    ],
  };
}

/**
 * Bóc tách trường dữ liệu OCR chuẩn tiếng Việt từ nội dung chứng từ để tự động autofill vào Hồ sơ
 */
function extractStructuredOcrFields(rawText: string, itemCode: string): {
  fields: Record<string, string>;
  autofillAddressFull?: string;
  autofillAreaM2?: string;
} {
  const fields: Record<string, string> = {};
  const text = rawText.replace(/\s+/g, ' ').trim();
  const norm = normalizeVi(rawText);
  let autofillAddressFull: string | undefined;
  let autofillAreaM2: string | undefined;

  const certNo =
    text.match(/(?:số\s*(?:vào\s*sổ|phát\s*hành|gcn|giấy\s*chứng\s*nhận)\s*[:.]?\s*)([A-Z0-9./-]{4,30})/i) ??
    norm.match(/(?:so\s*(?:vao\s*so|phat\s*hanh|gcn|giay\s*chung\s*nhan)\s*[:.]?\s*)([a-z0-9./-]{4,30})/i);
  if (certNo?.[1]) fields['soChungNhan'] = certNo[1].trim().toUpperCase();

  const plotNo =
    text.match(/(?:thửa\s*đất\s*số|thửa\s*số)\s*[:.]?\s*([0-9A-Za-z/-]{1,20})/i) ??
    norm.match(/(?:thua\s*dat\s*so|thua\s*so)\s*[:.]?\s*([0-9a-z/-]{1,20})/i);
  if (plotNo?.[1]) fields['soThua'] = plotNo[1].trim().toUpperCase();

  const mapSheetNo =
    text.match(/(?:tờ\s*bản\s*đồ\s*số|tờ\s*số)\s*[:.]?\s*([0-9A-Za-z/-]{1,20})/i) ??
    norm.match(/(?:to\s*ban\s*do\s*so|to\s*so)\s*[:.]?\s*([0-9a-z/-]{1,20})/i);
  if (mapSheetNo?.[1]) fields['toBanDo'] = mapSheetNo[1].trim().toUpperCase();

  const landArea =
    text.match(/(?:diện\s*tích(?:\s*đất)?)\s*[:.]?\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:m2|m²)/i) ??
    norm.match(/(?:dien\s*tich(?:\s*dat)?)\s*[:.]?\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:m2|m²)/i);
  if (landArea?.[1]) {
    const cleanNum = landArea[1].replace(',', '.');
    fields['landAreaM2'] = cleanNum;
    autofillAreaM2 = cleanNum;
  }

  const floorArea =
    text.match(/(?:diện\s*tích\s*sàn|tổng\s*sàn)\s*[:.]?\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:m2|m²)/i) ??
    norm.match(/(?:dien\s*tich\s*san|tong\s*san)\s*[:.]?\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:m2|m²)/i);
  if (floorArea?.[1]) {
    fields['floorAreaM2'] = floorArea[1].replace(',', '.');
  }

  const addr =
    text.match(/(?:địa\s*chỉ(?:\s*thửa\s*đất)?|dia\s*chi(?:\s*thua\s*dat)?|tại)\s*[:.]?\s*([^.;\n]{10,160})/i);
  if (addr?.[1]) {
    fields['addressFull'] = addr[1].trim();
    autofillAddressFull = addr[1].trim();
  }

  const taxCode =
    text.match(/(?:mã\s*số\s*thuế|ma\s*so\s*thue|mst)\s*[:.]?\s*(\d{10}(?:-\d{3})?)/i);
  if (taxCode?.[1]) fields['taxCode'] = taxCode[1].trim();

  const plate =
    text.match(/(?:biển\s*số(?:\s*xe)?|bien\s*so(?:\s*xe)?)\s*[:.]?\s*([0-9]{2}[A-Z]{1,2}[-\s]?[0-9]{3,5}\.?[0-9]{0,2})/i);
  if (plate?.[1]) fields['plateNo'] = plate[1].trim().toUpperCase();

  const chassis = text.match(/(?:số\s*khung|so\s*khung)\s*[:.]?\s*([A-Z0-9]{8,22})/i);
  if (chassis?.[1]) fields['chassisNo'] = chassis[1].trim().toUpperCase();

  const serial = text.match(/(?:model|serial|số\s*máy|so\s*may|số\s*seri)\s*[:.]?\s*([A-Z0-9._-]{4,32})/i);
  if (serial?.[1]) fields['serialOrModel'] = serial[1].trim().toUpperCase();

  const invoiceNo = text.match(/(?:số\s*hóa\s*đơn|so\s*hoa\s*don|invoice\s*no\.?)\s*[:.]?\s*([A-Z0-9/-]{4,24})/i);
  if (invoiceNo?.[1]) fields['invoiceNo'] = invoiceNo[1].trim().toUpperCase();

  fields['ocrSourceDocument'] = itemCode;
  return { fields, autofillAddressFull, autofillAreaM2 };
}

export function validateAndExtractChecklistDocument(params: {
  itemCode: string;
  itemName: string;
  fileName: string;
  mimeType: string;
  contentBase64: string;
  extractedTextHint?: string;
}): DocumentOcrValidationResult {
  const rule = getRuleForChecklistItem(params.itemCode, params.itemName);
  const cleanedB64 = params.contentBase64.includes(',')
    ? params.contentBase64.split(',').pop() ?? ''
    : params.contentBase64;
  const buffer = Buffer.from(cleanedB64, 'base64');

  if (!verifyFileMagicBytes(buffer, params.mimeType, params.fileName)) {
    return {
      valid: false,
      confidenceScore: 0,
      detectedCategory: 'Tệp không hợp lệ / Sai chữ ký định dạng',
      expectedCategory: rule.expectedLabel,
      rejectionReason: `Tệp "${params.fileName}" bị hỏng hoặc không đúng định dạng thật (chỉ chấp nhận PDF, JPG, PNG, WebP, DOCX, XLSX hợp lệ). Vui lòng tải đúng chứng từ cho bước "${rule.expectedLabel}".`,
      extractedFields: {},
    };
  }

  const parsedBufferText = extractRawTextFromBuffer(buffer, params.mimeType, params.fileName);
  const combinedRawText = `${params.fileName} ${params.extractedTextHint ?? ''} ${parsedBufferText}`.trim();
  const normalizedBlob = normalizeVi(combinedRawText);

  // 1. Kiểm tra chéo: người dùng có cố tình / vô ý tải nhầm loại chứng từ khác không?
  const hasExpectedSignal = rule.requiredHints.some((re) => re.test(normalizedBlob));
  for (const mismatch of rule.crossMismatchRules) {
    if (mismatch.pattern.test(normalizedBlob) && !hasExpectedSignal) {
      return {
        valid: false,
        confidenceScore: 0.12,
        detectedCategory: mismatch.label,
        expectedCategory: rule.expectedLabel,
        rejectionReason: `Phát hiện tải nhầm chứng từ! Tệp "${params.fileName}" có dấu hiệu là "${mismatch.label}", KHÔNG khớp với yêu cầu "${rule.expectedLabel}" của bước hiện tại. Vui lòng kiểm tra và tải lại đúng chứng từ hợp lệ.`,
        extractedFields: {},
      };
    }
  }

  // 2. Bắt buộc có tín hiệu khớp đúng loại chứng từ bước này
  if (!hasExpectedSignal) {
    return {
      valid: false,
      confidenceScore: 0.25,
      detectedCategory: 'Chứng từ chưa nhận diện khớp bước hiện tại',
      expectedCategory: rule.expectedLabel,
      rejectionReason: `Tệp "${params.fileName}" không chứa thông tin pháp lý khớp với yêu cầu "${rule.expectedLabel}" (${params.itemCode}). Để đảm bảo an toàn pháp lý trước khi chuyển bước, vui lòng cung cấp đúng chứng từ hợp lệ.`,
      extractedFields: {},
    };
  }

  const { fields, autofillAddressFull, autofillAreaM2 } = extractStructuredOcrFields(
    `${params.extractedTextHint ?? ''} ${parsedBufferText}`,
    params.itemCode,
  );
  const extractedCount = Object.keys(fields).length;
  const confidenceScore = Math.min(0.99, Number((0.86 + Math.min(0.12, extractedCount * 0.02)).toFixed(2)));

  return {
    valid: true,
    confidenceScore,
    detectedCategory: rule.expectedLabel,
    expectedCategory: rule.expectedLabel,
    extractedFields: {
      ...fields,
      fileName: params.fileName,
      verifiedMatchLabel: rule.expectedLabel,
    },
    autofillAddressFull,
    autofillAreaM2,
  };
}
