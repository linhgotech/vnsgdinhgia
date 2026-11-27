import {
  signInternalServiceRequest,
  verifyInternalHmacHeaders,
} from '../src/security/internal-auth.guard';
import { validateFileMagicBytes } from '../src/security/magic-bytes.util';

describe('Render Zero-Trust Internal HMAC & Magic Bytes Upload Hardening', () => {
  const secret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

  test('Chấp nhận request nội bộ NestJS <-> FastAPI ký HMAC-SHA256 hợp lệ trong cửa sổ 30s', () => {
    const body = JSON.stringify({ caseId: 'case-1', method: 'COMPARISON' });
    const nowMs = Date.now();
    const headers = signInternalServiceRequest({
      method: 'POST',
      path: '/api/v1/calc/comparison',
      rawBody: body,
      secret,
      nowMs,
    });

    const verified = verifyInternalHmacHeaders({
      secret,
      timestampHeader: headers['X-VNSG-Timestamp'],
      signatureHeader: headers['X-VNSG-Internal-Signature'],
      method: 'POST',
      path: '/api/v1/calc/comparison',
      rawBody: body,
      nowMs: nowMs + 10_000,
    });
    expect(verified.valid).toBe(true);
  });

  test('Chặn Replay Attack vượt quá 30 giây và chữ ký HMAC bị sửa đổi', () => {
    const body = JSON.stringify({ caseId: 'case-1' });
    const nowMs = Date.now();
    const headers = signInternalServiceRequest({
      method: 'POST',
      path: '/api/v1/ocr/extract',
      rawBody: body,
      secret,
      nowMs: nowMs - 45_000,
    });

    const expired = verifyInternalHmacHeaders({
      secret,
      timestampHeader: headers['X-VNSG-Timestamp'],
      signatureHeader: headers['X-VNSG-Internal-Signature'],
      method: 'POST',
      path: '/api/v1/ocr/extract',
      rawBody: body,
      nowMs,
    });
    expect(expired.valid).toBe(false);
    expect(expired.code).toBe('INTERNAL_HMAC_REPLAY_WINDOW_EXCEEDED');

    const freshHeaders = signInternalServiceRequest({
      method: 'POST',
      path: '/api/v1/ocr/extract',
      rawBody: body,
      secret,
      nowMs,
    });
    const tamperedBody = verifyInternalHmacHeaders({
      secret,
      timestampHeader: freshHeaders['X-VNSG-Timestamp'],
      signatureHeader: freshHeaders['X-VNSG-Internal-Signature'],
      method: 'POST',
      path: '/api/v1/ocr/extract',
      rawBody: JSON.stringify({ caseId: 'case-HACKED' }),
      nowMs,
    });
    expect(tamperedBody.valid).toBe(false);
    expect(tamperedBody.code).toBe('INTERNAL_HMAC_SIGNATURE_MISMATCH');
  });

  test('Magic Bytes Validator chấp nhận PDF/PNG thật và chặn file HTML/script đổi đuôi .pdf', () => {
    const pdfBuf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>', 'ascii');
    expect(validateFileMagicBytes(pdfBuf, 'application/pdf').valid).toBe(true);

    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    expect(validateFileMagicBytes(pngBuf, 'image/png').valid).toBe(true);

    const spoofedHtmlAsPdf = Buffer.from('<!DOCTYPE html><script>alert(1)</script>', 'utf8');
    const spoofCheck = validateFileMagicBytes(spoofedHtmlAsPdf, 'application/pdf');
    expect(spoofCheck.valid).toBe(false);

    const mismatchMime = validateFileMagicBytes(pngBuf, 'application/pdf');
    expect(mismatchMime.valid).toBe(false);
  });
});
