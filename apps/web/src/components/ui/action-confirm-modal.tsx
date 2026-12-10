'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, X } from 'lucide-react';

export interface ActionConfirmConfig {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'approve' | 'reject' | 'warn';
  reasonLabel?: string;
  reasonPlaceholder?: string;
  requireReason?: boolean;
  minReasonLength?: number;
  initialReason?: string;
  extraFieldLabel?: string;
  extraFieldPlaceholder?: string;
  requireExtraField?: boolean;
}

interface ActionConfirmModalProps {
  open: boolean;
  config: ActionConfirmConfig | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string, extraValue: string) => void | Promise<void>;
}

/**
 * Popup xác nhận nghiệp vụ chuẩn (Duyệt, Từ chối, Miễn trừ, Trả lại, Thu hồi, Vô hiệu hóa...)
 * luôn kèm ô textarea nhập nguyên do / ghi chú thẩm định để lưu vào Nhật ký Hồ sơ.
 */
export function ActionConfirmModal({
  open,
  config,
  busy = false,
  onCancel,
  onConfirm,
}: ActionConfirmModalProps) {
  const [reason, setReason] = useState('');
  const [extraValue, setExtraValue] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open && config) {
      setReason(config.initialReason ?? '');
      setExtraValue('');
      setLocalError(null);
    }
  }, [open, config]);

  if (!open || !config) return null;

  const minLen = config.minReasonLength ?? (config.requireReason ? 5 : 0);

  async function handleSubmit() {
    if (!config) return;
    const trimmed = reason.trim();
    if (config.requireReason && trimmed.length < minLen) {
      setLocalError(`Vui lòng nhập nguyên do tối thiểu ${minLen} ký tự để lưu hồ sơ kiểm toán.`);
      return;
    }
    if (config.requireExtraField && !extraValue.trim()) {
      setLocalError(`Vui lòng nhập ${config.extraFieldLabel ?? 'thông tin xác thực bắt buộc'}.`);
      return;
    }
    setLocalError(null);
    await onConfirm(trimmed, extraValue.trim());
  }

  const toneStyles =
    config.tone === 'approve'
      ? {
          iconBg: 'bg-emerald-100 text-emerald-700',
          border: 'border-emerald-200/90',
          btn: 'bg-gradient-to-r from-emerald-600 to-emerald-700 text-white hover:brightness-105',
          Icon: CheckCircle2,
        }
      : config.tone === 'reject'
        ? {
            iconBg: 'bg-rose-100 text-rose-700',
            border: 'border-rose-200/90',
            btn: 'bg-gradient-to-r from-rose-600 to-rose-700 text-white hover:brightness-105',
            Icon: ShieldAlert,
          }
        : {
            iconBg: 'bg-amber-100 text-amber-700',
            border: 'border-amber-200/90',
            btn: 'bg-gradient-to-r from-amber-600 to-amber-700 text-white hover:brightness-105',
            Icon: AlertTriangle,
          };

  const Icon = toneStyles.Icon;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="no-print fixed inset-0 z-[115] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
    >
      <div
        className={`vnsg-glass-shell max-h-[90vh] w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-[26px] border-2 bg-white/95 p-6 shadow-2xl ${toneStyles.border}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${toneStyles.iconBg}`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-base font-black text-slate-900">{config.title}</h3>
              <p className="mt-1 break-words text-xs leading-relaxed text-slate-600 [overflow-wrap:anywhere]">
                {config.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Đóng hộp thoại xác nhận"
            className="shrink-0 rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              {config.reasonLabel ?? 'Nguyên do / Ghi chú kiểm tra (lưu vào Nhật ký Hồ sơ)'}
              {config.requireReason && <span className="ml-0.5 text-rose-700">*</span>}
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                config.reasonPlaceholder ??
                'Nhập nguyên do hoặc ghi chú chuyên môn (nếu có)...'
              }
              className="vnsg-glass-input w-full rounded-2xl px-3.5 py-2.5 text-xs text-slate-900"
            />
          </div>

          {config.extraFieldLabel && (
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {config.extraFieldLabel}
                {config.requireExtraField && <span className="ml-0.5 text-rose-700">*</span>}
              </label>
              <input
                value={extraValue}
                onChange={(e) => setExtraValue(e.target.value)}
                placeholder={config.extraFieldPlaceholder ?? ''}
                className="vnsg-glass-input w-full rounded-xl px-3.5 py-2 font-mono text-xs font-bold text-slate-900"
              />
            </div>
          )}

          {localError && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">
              {localError}
            </p>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSubmit()}
            className={`rounded-full px-5 py-2 text-xs font-extrabold shadow-sm transition disabled:opacity-60 ${toneStyles.btn}`}
          >
            {busy ? 'Đang xử lý...' : config.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
