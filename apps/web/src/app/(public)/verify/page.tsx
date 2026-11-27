'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { QrCode, Search, ShieldCheck } from 'lucide-react';

export default function VerifyLandingPage() {
  const router = useRouter();
  const [code, setCode] = useState('');

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = code.trim();
    if (!cleaned) return;
    router.push(`/verify/${encodeURIComponent(cleaned)}`);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--vnsg-bg-canvas)] p-6">
      <div className="w-full max-w-lg rounded-2xl border border-[var(--vnsg-border-default)] bg-white p-8 shadow-[var(--vnsg-shadow-card)]">
        <div className="flex items-center gap-2 text-[var(--vnsg-brand-primary)]">
          <ShieldCheck className="h-6 w-6" />
          <span className="text-sm font-extrabold">VALUOS-VN • CỔNG XÁC THỰC CHỨNG THƯ QR</span>
        </div>
        <h1 className="mt-3 text-2xl font-extrabold text-[var(--vnsg-text-primary)]">
          Tra cứu Chứng thư Thẩm định giá Thật / Giả trong 3 giây
        </h1>
        <p className="mt-2 text-sm text-[var(--vnsg-text-secondary)]">
          Xác minh chữ ký mật mã Ed25519, trạng thái hiệu lực tối đa 06 tháng theo Luật Giá 16/2023 và thông tin thẻ Thẩm định viên hành nghề.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <label className="block text-xs font-bold text-[var(--vnsg-text-primary)]">
            Nhập mã xác thực trên Chứng thư (VD: VNSG-DEMO-2026)
          </label>
          <div className="flex gap-2">
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="VNSG-XXXXXXXXXXXX"
              className="flex-1 rounded-lg border border-[var(--vnsg-border-strong)] px-3.5 py-2.5 font-mono text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--vnsg-brand-primary)] px-5 py-2.5 text-sm font-bold text-white hover:bg-[var(--vnsg-brand-primary-hover)]"
            >
              <Search className="h-4 w-4" />
              Kiểm tra
            </button>
          </div>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-[var(--vnsg-border-default)] pt-4 text-xs text-[var(--vnsg-text-muted)]">
          <span className="inline-flex items-center gap-1">
            <QrCode className="h-4 w-4" /> Bảo vệ bởi VNSG-Shield Ed25519
          </span>
          <Link href="/" className="font-bold text-[var(--vnsg-brand-primary)] hover:underline">
            Về trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}
