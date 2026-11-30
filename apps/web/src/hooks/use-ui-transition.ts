'use client';

import { create } from 'zustand';

export interface SplashTriggerOptions {
  durationMs?: number;
  noticeText?: string;
  noticeTone?: 'gold' | 'success';
  onComplete?: () => void;
}

interface UiTransitionState {
  // 2.5s Radiant Golden Dragon Splash Overlay
  splashOpen: boolean;
  splashKey: number;
  splashDurationMs: number;
  splashNoticeText: string | null;
  splashNoticeTone: 'gold' | 'success';
  splashOnComplete: (() => void) | null;
  triggerSplash: (opts?: SplashTriggerOptions) => void;
  closeSplash: () => void;

  // Lightweight top step/navigation/API progress bar
  pendingOps: number;
  stepPulseKey: number;
  beginOp: () => void;
  endOp: () => void;
  pulseStepTransition: () => void;
}

export const useUiTransitionStore = create<UiTransitionState>((set, get) => ({
  splashOpen: true, // Tự động chạy splash rồng vàng hào quang 2.5s ngay khi mới vào hệ thống
  splashKey: 1,
  splashDurationMs: 2500,
  splashNoticeText: null,
  splashNoticeTone: 'gold',
  splashOnComplete: null,

  triggerSplash: (opts) =>
    set((prev) => ({
      splashOpen: true,
      splashKey: prev.splashKey + 1,
      splashDurationMs: opts?.durationMs ?? 2500,
      splashNoticeText: opts?.noticeText ?? null,
      splashNoticeTone: opts?.noticeTone ?? 'gold',
      splashOnComplete: opts?.onComplete ?? null,
    })),

  closeSplash: () => {
    const cb = get().splashOnComplete;
    set({
      splashOpen: false,
      splashNoticeText: null,
      splashOnComplete: null,
    });
    if (cb) {
      cb();
    }
  },

  pendingOps: 0,
  stepPulseKey: 0,

  beginOp: () => set((prev) => ({ pendingOps: prev.pendingOps + 1 })),
  endOp: () => set((prev) => ({ pendingOps: Math.max(0, prev.pendingOps - 1) })),
  pulseStepTransition: () => set((prev) => ({ stepPulseKey: prev.stepPulseKey + 1 })),
}));
