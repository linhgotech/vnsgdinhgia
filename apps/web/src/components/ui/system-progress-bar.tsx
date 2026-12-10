'use client';

import { useEffect, useState } from 'react';

interface SystemProgressBarProps {
  visible: boolean;
  progress?: number;
  label: string;
  sublabel?: string;
}

/**
 * Thanh tiến trình nội bộ chuẩn hệ thống ĐỊNH GIÁ (không dùng progress bar mặc định của trình duyệt)
 */
export function SystemProgressBar({
  visible,
  progress,
  label,
  sublabel,
}: SystemProgressBarProps) {
  const [autoPct, setAutoPct] = useState(24);

  useEffect(() => {
    if (!visible || progress !== undefined) {
      setAutoPct(24);
      return;
    }
    setAutoPct(28);
    const id = window.setInterval(() => {
      setAutoPct((prev) => (prev >= 92 ? 92 : prev + Math.max(4, Math.round((92 - prev) * 0.25))));
    }, 180);
    return () => window.clearInterval(id);
  }, [visible, progress]);

  if (!visible) return null;
  const clamped = Math.max(4, Math.min(100, Math.round(progress ?? autoPct)));

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className="rounded-2xl border border-[#e3c683]/80 bg-gradient-to-r from-[#fffcf2] via-white to-[#f0f6ff] px-4 py-3 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800">
        <span className="truncate">{label}</span>
        <span className="shrink-0 font-mono text-[#8f6015]">{clamped}%</span>
      </div>
      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full border border-[#e3c683]/60 bg-slate-100">
        <div
          style={{ width: `${clamped}%` }}
          className="relative h-full rounded-full bg-gradient-to-r from-[#b8821f] via-[#e4b84d] to-[#2f6fed] transition-[width] duration-200 ease-out"
        >
          <span className="vnsg-progress-shimmer absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
        </div>
      </div>
      {sublabel && <p className="mt-1.5 text-[11px] font-medium text-slate-500">{sublabel}</p>}
    </div>
  );
}
