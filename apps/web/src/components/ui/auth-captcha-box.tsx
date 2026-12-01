'use client';

import Image from 'next/image';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface AuthCaptchaBoxProps {
  svgDataUri: string | null;
  answer: string;
  loading?: boolean;
  lockSeconds: number;
  onAnswerChange: (value: string) => void;
  onRefresh: () => void;
}

export function AuthCaptchaBox({
  svgDataUri,
  answer,
  loading = false,
  lockSeconds,
  onAnswerChange,
  onRefresh,
}: AuthCaptchaBoxProps) {
  return (
    <div className="space-y-2.5 rounded-2xl border border-amber-300/90 bg-amber-50/75 p-3.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-extrabold text-[#7a5010]">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#991b1b]" />
          Xác thực Mã CAPTCHA hệ thống
          <span className="font-extrabold text-[#991b1b]" aria-hidden="true">
            *
          </span>
        </span>
        {lockSeconds > 0 && (
          <span className="rounded-full bg-[#991b1b] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-white">
            Khóa {lockSeconds}s
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex h-[52px] w-[176px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-inner">
          {svgDataUri ? (
            <Image
              src={svgDataUri}
              alt="Mã CAPTCHA xác thực bảo mật"
              width={176}
              height={52}
              unoptimized
              className="h-[52px] w-[176px] select-none object-contain"
            />
          ) : (
            <span className="text-[11px] font-semibold text-slate-400">Đang tạo mã...</span>
          )}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-[#2f6fed] hover:text-[#2f6fed] disabled:opacity-50"
          aria-label="Tải mã CAPTCHA mới"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Đổi mã
        </button>

        <input
          type="text"
          required
          maxLength={8}
          autoComplete="off"
          value={answer}
          onChange={(e) => onAnswerChange(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          placeholder="Nhập 5 ký tự"
          className="vnsg-glass-input min-w-[130px] flex-1 rounded-xl px-3.5 py-2.5 font-mono text-sm font-black uppercase tracking-[0.22em] text-slate-900"
        />
      </div>
    </div>
  );
}
