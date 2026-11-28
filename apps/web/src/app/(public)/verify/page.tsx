'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { QrCode, Search, ShieldCheck, CheckCircle2, Lock } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';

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
    <AppShell
      requireAuth={false}
      title="Tra cứu QR Chứng thư Thẩm định giá"
      subtitle="Xác thực thật / giả trong 3 giây bằng chữ ký mật mã Ed25519 & Chuỗi kiểm toán WORM 10 năm"
    >
      <div className="mx-auto max-w-2xl py-6">
        <div className="vnsg-hologram-card rounded-[28px] p-7 sm:p-9">
          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/90 bg-white/85 px-3.5 py-1.5 text-xs font-bold text-[#2f6fed]">
              <ShieldCheck className="h-4 w-4" />
              ĐỊNH GIÁ Toàn Trình • Cổng Xác thực Công khai
            </div>

            <h2 className="mt-4 text-2xl font-black text-slate-900 sm:text-3xl">
              Xác minh Chứng thư Thẩm định giá Chuẩn Luật Giá 16/2023
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Quét mã QR hoặc nhập mã xác thực in trên Chứng thư để kiểm tra chữ ký mật mã Ed25519,
              hiệu lực tối đa 06 tháng và thẻ Thẩm định viên hành nghề Bộ Tài chính (NĐ 78/2024).
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                Mã xác thực Chứng thư (VD: VNSG-XXXXXXXXXXXX)
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="VNSG-XXXXXXXXXXXX"
                  className="vnsg-glass-input flex-1 rounded-2xl px-4 py-3 font-mono text-sm font-bold text-slate-900"
                />
                <button
                  type="submit"
                  className="vnsg-cobalt-btn inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-bold"
                >
                  <Search className="h-4 w-4" />
                  Kiểm tra ngay
                </button>
              </div>
            </form>

            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-white/75 pt-5 text-xs text-slate-600 sm:grid-cols-3">
              <div className="flex items-center gap-2 rounded-2xl bg-white/65 px-3 py-2.5 font-semibold">
                <QrCode className="h-4 w-4 text-[#2f6fed]" />
                Chữ ký số Ed25519
              </div>
              <div className="flex items-center gap-2 rounded-2xl bg-white/65 px-3 py-2.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Hiệu lực ≤ 06 tháng
              </div>
              <div className="flex items-center gap-2 rounded-2xl bg-white/65 px-3 py-2.5 font-semibold">
                <Lock className="h-4 w-4 text-[#8c672b]" />
                Ẩn giá trị bảo mật
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
