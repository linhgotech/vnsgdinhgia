export type AllowedVnsgUploadMime =
  | 'application/pdf'
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp';

export interface MagicByteCheckResult {
  valid: boolean;
  detectedMime: AllowedVnsgUploadMime | null;
  reason?: string;
}

/**
 * Kiểm tra Magic Bytes thực tế của nội dung file upload (PDF/JPEG/PNG/WebP),
 * chặn giả mạo phần mở rộng file (.exe/.html/.svg đổi tên thành .pdf/.jpg).
 */
export function validateFileMagicBytes(
  buffer: Buffer,
  declaredMime: string,
): MagicByteCheckResult {
  if (!buffer || buffer.length < 12) {
    return { valid: false, detectedMime: null, reason: 'Tệp quá nhỏ hoặc rỗng (< 12 bytes).' };
  }

  let detected: AllowedVnsgUploadMime | null = null;

  // PDF: 25 50 44 46 2D ("%PDF-")
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    detected = 'application/pdf';
  }
  // JPEG: FF D8 FF
  else if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    detected = 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    detected = 'image/png';
  }
  // WebP: "RIFF" .... "WEBP"
  else if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    detected = 'image/webp';
  }

  if (!detected) {
    return {
      valid: false,
      detectedMime: null,
      reason: 'Magic Bytes không khớp bất kỳ định dạng PDF/JPEG/PNG/WebP hợp lệ nào.',
    };
  }

  if (declaredMime && declaredMime.toLowerCase() !== detected) {
    return {
      valid: false,
      detectedMime: detected,
      reason: `Phát hiện giả mạo MIME: khai báo '${declaredMime}' nhưng Magic Bytes thực tế là '${detected}'.`,
    };
  }

  return { valid: true, detectedMime: detected };
}
