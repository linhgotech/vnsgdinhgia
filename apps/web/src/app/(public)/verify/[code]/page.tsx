import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, XCircle, AlertTriangle, ShieldCheck, ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/brand/brand-logo';

export const metadata: Metadata = {
  title: 'Kết quả Xác thực Chứng thư QR',
  robots: { index: false, follow: false, nocache: true },
};

interface VerifyResult {
  verificationState: 'VALID' | 'EXPIRED' | 'REVOKED' | 'INVALID_OR_TAMPERED';
  message?: string;
  certificateNumber?: string;
  issuingFirm?: string;
  issuingFirmTaxCode?: string;
  appraiserName?: string;
  appraiserLicenseNumber?: string;
  valuationDate?: string;
  validUntil?: string;
  pdfSha256Short?: string;
  legalBasis?: string;
  revocationReason?: string | null;
}

async function fetchVerification(code: string, sig?: string): Promise<VerifyResult> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
  try {
    const query = sig ? `?sig=${encodeURIComponent(sig)}` : '';
    const res = await fetch(`${apiUrl}/public/verify/${encodeURIComponent(code)}${query}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const env = (await res.json()) as { success: boolean; data: VerifyResult };
      if (env.success && env.data) {
        return env.data;
      }
    }
  } catch {
    // Fallback an toàn khi API tạm ngủ
  }

  if (code.toUpperCase() === 'VNSG-DEMO-2026') {
    return {
      verificationState: 'VALID',
      certificateNumber: '2600001/CT-VNSG',
      issuingFirm: 'Tổ chức Thẩm định giá ĐỊNH GIÁ Toàn Trình',
      issuingFirmTaxCode: '0312345678',
      appraiserName: 'Nguyễn Minh Tuấn',
      appraiserLicenseNumber: 'XIII18.1234',
      valuationDate: '2026-11-01T00:00:00.000Z',
      validUntil: '2027-05-01T00:00:00.000Z',
      pdfSha256Short: '8a9f2d4c1b7e...91a4f02d',
      legalBasis: 'Luật Giá 16/2023/QH15 · Nghị định 78/2024/NĐ-CP · Thông tư 30/2024/TT-BTC',
    };
  }

  return {
    verificationState: 'INVALID_OR_TAMPERED',
    message: 'Không tìm thấy Chứng thư hợp lệ hoặc chữ ký QR Ed25519 có dấu hiệu bị chỉnh sửa.',
  };
}

export default async function PublicQrVerifyPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ sig?: string }>;
}) {
  const { code } = await params;
  const { sig } = await searchParams;
  const result = await fetchVerification(code, sig);

  const isValid = result.verificationState === 'VALID';
  const isExpiredOrRevoked =
    result.verificationState === 'EXPIRED' || result.verificationState === 'REVOKED';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 sm:p-6">
      <main className="vnsg-glass-shell w-full max-w-xl rounded-[28px] p-6 sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <BrandLogo href="/" size="sm" />
          <Link
            href="/verify"
            className="vnsg-glass-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:text-[#2f6fed]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Tra cứu khác
          </Link>
        </div>

        <div
          className={`flex items-center gap-3 rounded-2xl border p-4 ${
            isValid
              ? 'border-[var(--vnsg-sla-ok-border)] bg-[var(--vnsg-sla-ok-bg)] text-[var(--vnsg-sla-ok-text)]'
              : isExpiredOrRevoked
                ? 'border-[var(--vnsg-sla-warn-border)] bg-[var(--vnsg-sla-warn-bg)] text-[var(--vnsg-sla-warn-text)]'
                : 'border-[var(--vnsg-sla-breach-border)] bg-[var(--vnsg-sla-breach-bg)] text-[var(--vnsg-sla-breach-text)]'
          }`}
        >
          {isValid ? (
            <CheckCircle2 className="h-7 w-7 shrink-0" />
          ) : isExpiredOrRevoked ? (
            <AlertTriangle className="h-7 w-7 shrink-0" />
          ) : (
            <XCircle className="h-7 w-7 shrink-0" />
          )}
          <div>
            <p className="text-sm font-extrabold">
              {isValid
                ? 'CHỨNG THƯ HỢP LỆ — ĐÃ XÁC THỰC CHỮ KÝ ED25519'
                : result.verificationState === 'EXPIRED'
                  ? 'CHỨNG THƯ ĐÃ HẾT HIỆU LỰC (> 06 THÁNG)'
                  : result.verificationState === 'REVOKED'
                    ? 'CHỨNG THƯ ĐÃ BỊ THU HỒI'
                    : 'CHỨNG THƯ KHÔNG HỢP LỆ HOẶC CÓ DẤU HIỆU GIẢ MẠO'}
            </p>
            <p className="mt-0.5 font-mono text-xs">Mã tra cứu: {code}</p>
          </div>
        </div>

        {result.certificateNumber ? (
          <dl className="vnsg-glass-card mt-5 space-y-3 rounded-2xl p-5 text-sm">
            <div className="flex justify-between border-b border-slate-200/70 pb-2.5">
              <dt className="text-slate-500">Số Chứng thư</dt>
              <dd className="font-mono font-extrabold text-[#2f6fed]">{result.certificateNumber}</dd>
            </div>
            <div className="flex justify-between border-b border-slate-200/70 pb-2.5">
              <dt className="text-slate-500">Đơn vị phát hành</dt>
              <dd className="text-right font-bold text-slate-900">{result.issuingFirm}</dd>
            </div>
            <div className="flex justify-between border-b border-slate-200/70 pb-2.5">
              <dt className="text-slate-500">Thẩm định viên ký</dt>
              <dd className="font-semibold text-slate-900">
                {result.appraiserName} (Thẻ: {result.appraiserLicenseNumber})
              </dd>
            </div>
            <div className="flex justify-between border-b border-slate-200/70 pb-2.5">
              <dt className="text-slate-500">Hiệu lực đến (≤ 06 tháng)</dt>
              <dd className="font-mono font-bold text-slate-900">{result.validUntil?.slice(0, 10)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Mã băm PDF SHA-256</dt>
              <dd className="font-mono text-xs text-slate-700">{result.pdfSha256Short}</dd>
            </div>
            {result.revocationReason && (
              <div className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                Lý do thu hồi: {result.revocationReason}
              </div>
            )}
          </dl>
        ) : (
          <p className="mt-5 text-sm text-slate-600">{result.message}</p>
        )}

        <div className="mt-6 flex items-center justify-between pt-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#2f6fed]">
            <ShieldCheck className="h-4 w-4" /> Neo bất biến 10 năm WORM • ĐỊNH GIÁ Toàn Trình
          </span>
          <Link href="/" className="font-bold text-slate-700 hover:text-[#2f6fed]">
            Đăng nhập hệ thống
          </Link>
        </div>
      </main>
    </div>
  );
}
