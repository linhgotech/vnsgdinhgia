'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Building2, CheckCircle2, Sparkles } from 'lucide-react';
import { useVnsgSessionStore } from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
import { registerApiProgressHook } from '@/lib/api-client';

/**
 * Màn hình khởi động & chuyển phiên chuyên nghiệp (Zero-Flash + Cá thể hóa Tổ chức):
 * - Logo Rồng Vàng tỏa hào quang ánh kim
 * - Thanh progress bar chạy mượt mà đúng 2.5 giây
 * - Hiển thị ĐỊNH GIÁ + Slogan Tự Động Toàn Trình + Tên Tổ chức nổi bật của User
 * - Nếu có waitForPath (VD: /dashboard), chỉ fade-out SAU KHI /dashboard đã mount xong phía dưới
 *   nên tuyệt đối không bao giờ bị chớp lại màn hình đăng nhập!
 */
export function DragonSplashOverlay() {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const sessionUser = useVnsgSessionStore((s) => s.user);
  const isPlatformAdmin =
    sessionUser?.role === 'ROOT_ADMIN' || sessionUser?.role === 'SUPER_ADMIN';
  const sessionTenantName = isPlatformAdmin
    ? 'Quản trị Tổng thể Hệ thống'
    : sessionUser?.tenantName ?? null;
  const splashOpen = useUiTransitionStore((s) => s.splashOpen);
  const splashKey = useUiTransitionStore((s) => s.splashKey);
  const splashDurationMs = useUiTransitionStore((s) => s.splashDurationMs);
  const splashNoticeText = useUiTransitionStore((s) => s.splashNoticeText);
  const splashNoticeTone = useUiTransitionStore((s) => s.splashNoticeTone);
  const splashOrganizationName = useUiTransitionStore((s) => s.splashOrganizationName);
  const splashWaitForPath = useUiTransitionStore((s) => s.splashWaitForPath);
  const closeSplash = useUiTransitionStore((s) => s.closeSplash);

  const displayedOrgName = isPlatformAdmin
    ? 'Quản trị Tổng thể Hệ thống'
    : splashOrganizationName || sessionTenantName;

  const [progress, setProgress] = useState(0);
  const [barFinished, setBarFinished] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    if (!splashOpen) return;
    setProgress(0);
    setBarFinished(false);
    setFadingOut(false);

    let rafId = 0;
    const startTime = performance.now();
    const duration = Math.max(800, splashDurationMs);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const ratio = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - ratio, 2.4);
      setProgress(Math.round(eased * 100));

      if (ratio < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setProgress(100);
        setBarFinished(true);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [splashOpen, splashKey, splashDurationMs]);

  useEffect(() => {
    if (!splashOpen || !barFinished) return;

    const ready = !splashWaitForPath || pathname === splashWaitForPath;
    if (ready) {
      setFadingOut(true);
      const t = window.setTimeout(() => closeSplash(), 200);
      return () => window.clearTimeout(t);
    }

    const fallbackTimer = window.setTimeout(() => {
      setFadingOut(true);
      window.setTimeout(() => closeSplash(), 200);
    }, 2000);
    return () => window.clearTimeout(fallbackTimer);
  }, [splashOpen, barFinished, splashWaitForPath, pathname, closeSplash]);

  if (!splashOpen) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-gradient-to-br from-[#fdfbf6] via-[#f1f5fb] to-[#e9eff8] p-6 transition-opacity duration-200 ${
        fadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Nền Trống Đồng Đông Sơn sáng trong, rõ nét chuẩn pháp lý */}
      <div
        aria-hidden="true"
        className="vnsg-trong-dong-backdrop-splash pointer-events-none absolute inset-0 z-0 select-none"
      />
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(235,190,82,0.30)_0%,rgba(59,123,248,0.10)_48%,transparent_72%)] blur-2xl" />
      </div>

      <div className="vnsg-glass-shell relative z-10 flex w-full max-w-md flex-col items-center rounded-[32px] bg-white/75 px-8 py-10 text-center">
        {splashNoticeText && (
          <div
            className={`mb-5 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold shadow-sm ${
              splashNoticeTone === 'success'
                ? 'border-emerald-300 bg-emerald-50/95 text-emerald-800'
                : 'border-[#d9b25f] bg-[#fff9ea] text-[#7a5010]'
            }`}
          >
            {splashNoticeTone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0 text-[#c7932e]" />
            )}
            <span>{splashNoticeText}</span>
          </div>
        )}

        {/* Radiant Golden Dragon Crest with Multi-Layer Halo */}
        <div className="relative flex h-36 w-36 items-center justify-center">
          <div className="vnsg-dragon-halo-glow absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(245,205,98,0.62)_0%,rgba(214,156,44,0.28)_48%,transparent_74%)] blur-md" />
          <div className="vnsg-dragon-halo-ring absolute inset-1 rounded-full border-2 border-dashed border-[#d9a844]/60" />
          <div className="absolute inset-3 rounded-full border border-[#f5d57a]/70 shadow-[0_0_32px_rgba(218,162,48,0.55)]" />
          <div className="vnsg-dragon-float relative z-10 flex h-28 w-28 items-center justify-center">
            <Image
              src="/brand/logo-dinh-gia.png"
              alt="Biểu trưng Rồng Vàng ĐỊNH GIÁ"
              width={112}
              height={112}
              priority
              className="h-full w-full object-contain drop-shadow-[0_10px_24px_rgba(180,124,24,0.55)]"
            />
          </div>
        </div>

        {/* Smooth 2.5s Metallic Gold-to-Cobalt Progress Bar */}
        <div className="mt-6 w-full max-w-xs">
          <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-[#e3c683]/70 bg-white/80 shadow-inner">
            <div
              style={{ width: `${progress}%` }}
              className="relative h-full rounded-full bg-gradient-to-r from-[#b8821f] via-[#e4b84d] to-[#2f6fed] transition-[width] duration-75"
            >
              <span className="vnsg-progress-shimmer absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Đang đồng bộ không gian làm việc...</span>
            <span className="font-mono text-[#8f6015]">{progress}%</span>
          </div>
        </div>

        {/* Below Progress Bar: Prominent Gold ĐỊNH GIÁ + Framed Tự Động Toàn Trình + Personalized Organization Name */}
        <div className="mt-5 flex w-full flex-col items-center">
          <span className="vnsg-gold-title text-3xl font-black tracking-[0.12em]">
            ĐỊNH GIÁ
          </span>
          <span className="vnsg-slogan-badge mt-2 inline-flex items-center rounded-xl px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.22em]">
            Tự Động Toàn Trình
          </span>

          {displayedOrgName && (
            <div className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#d9b25f]/75 bg-gradient-to-r from-[#fffaf0] via-white to-[#eef4ff] px-4 py-2.5 shadow-[0_8px_22px_rgba(184,130,31,0.16)]">
              <Building2 className="h-4 w-4 shrink-0 text-[#b8821f]" />
              <span className="text-xs font-black uppercase tracking-wide text-slate-900">
                {displayedOrgName}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Thanh Progress Bar mảnh ở đỉnh màn hình cho mọi thao tác chuyển trang / chuyển bước / gọi API
 */
export function GlobalStepProgressBar() {
  const pathname = usePathname();
  const pendingOps = useUiTransitionStore((s) => s.pendingOps);
  const stepPulseKey = useUiTransitionStore((s) => s.stepPulseKey);
  const beginOp = useUiTransitionStore((s) => s.beginOp);
  const endOp = useUiTransitionStore((s) => s.endOp);

  const [visible, setVisible] = useState(false);
  const [widthPct, setWidthPct] = useState(0);

  useEffect(() => {
    return registerApiProgressHook((phase) => {
      if (phase === 'start') beginOp();
      else endOp();
    });
  }, [beginOp, endOp]);

  useEffect(() => {
    setVisible(true);
    setWidthPct(28);
    const t1 = window.setTimeout(() => setWidthPct(76), 110);
    const t2 = window.setTimeout(() => setWidthPct(100), 280);
    const t3 = window.setTimeout(() => {
      setVisible(false);
      setWidthPct(0);
    }, 520);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [pathname, stepPulseKey]);

  useEffect(() => {
    if (pendingOps > 0) {
      setVisible(true);
      setWidthPct((prev) => (prev < 35 ? 35 : Math.min(88, prev + 12)));
      const interval = window.setInterval(() => {
        setWidthPct((prev) => (prev < 88 ? prev + 5 : prev));
      }, 220);
      return () => window.clearInterval(interval);
    }
    if (visible) {
      setWidthPct(100);
      const t = window.setTimeout(() => {
        setVisible(false);
        setWidthPct(0);
      }, 240);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [pendingOps, visible]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed left-0 right-0 top-0 z-[9998] h-[3px] bg-transparent"
    >
      <div
        style={{ width: `${widthPct}%` }}
        className="h-full bg-gradient-to-r from-[#b8821f] via-[#e6ba4c] to-[#2f6fed] shadow-[0_0_10px_rgba(214,156,44,0.75)] transition-[width] duration-200 ease-out"
      />
    </div>
  );
}
