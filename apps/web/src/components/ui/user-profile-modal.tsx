'use client';

import { useState, type FormEvent } from 'react';
import {
  X,
  UserRound,
  KeyRound,
  Building2,
  Copy,
  Check,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useVnsgSessionStore, type VnsgSessionUser } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface UserProfileModalProps {
  open: boolean;
  onClose: () => void;
}

export function UserProfileModal({ open, onClose }: UserProfileModalProps) {
  const user = useVnsgSessionStore((s) => s.user);
  const updateUserLocal = useVnsgSessionStore((s) => s.updateUserLocal);

  const [tab, setTab] = useState<'profile' | 'password'>('profile');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (!open || !user) return null;

  async function handleCopyOrgCode() {
    if (!user) return;
    await navigator.clipboard?.writeText(user.tenantCode).catch(() => undefined);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  }

  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setBusy(true);
    try {
      const updated = await vnsgApiRequest<VnsgSessionUser>('/auth/me/profile', {
        method: 'PATCH',
        body: { fullName: fullName.trim() },
      });
      updateUserLocal(updated);
      setBanner({ type: 'success', text: 'Đã cập nhật thông tin cá nhân thành công!' });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể cập nhật thông tin.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    if (newPassword !== confirmNewPassword) {
      setBanner({ type: 'error', text: 'Mật khẩu mới nhập lại không khớp.' });
      return;
    }
    setBusy(true);
    try {
      const res = await vnsgApiRequest<{ changed: boolean; message: string }>(
        '/auth/me/change-password',
        {
          method: 'POST',
          body: {
            currentPassword,
            newPassword,
          },
        },
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setBanner({ type: 'success', text: res.message });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể đổi mật khẩu.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="vnsg-glass-shell w-full max-w-lg overflow-hidden rounded-[28px] p-6">
        <div className="flex items-start justify-between gap-3 border-b border-white/80 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#4f88f8] to-[#2b68e6] text-white shadow-md">
              <UserRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">{user.fullName}</h2>
              <p className="text-xs font-bold text-[#8c672b]">
                {user.permissions?.roleLabelVi ?? user.role}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại tài khoản"
            className="rounded-xl bg-white/80 p-1.5 text-slate-500 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Organization Summary Strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e3c683]/70 bg-[#fffaf0]/90 px-4 py-3 text-xs">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 font-bold text-slate-900">
              <Building2 className="h-3.5 w-3.5 text-[#c58e24]" />
              <span className="truncate">{user.tenantName}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Gmail: <strong className="font-mono">{user.email}</strong>
              {user.tenantTaxCode ? ` • MST: ${user.tenantTaxCode}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyOrgCode()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d9b25f] bg-white px-2.5 py-1.5 font-mono text-[11px] font-black text-[#7a5010] hover:bg-amber-50"
            title="Sao chép Mã tổ chức"
          >
            <span>{user.tenantCode}</span>
            {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Tabs */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100/80 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setTab('profile');
              setFullName(user.fullName);
              setBanner(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              tab === 'profile' ? 'bg-white text-[#2f6fed] shadow-sm' : 'text-slate-600'
            }`}
          >
            <UserRound className="h-3.5 w-3.5" />
            Thông tin cá nhân
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('password');
              setBanner(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              tab === 'password' ? 'bg-white text-[#2f6fed] shadow-sm' : 'text-slate-600'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Đổi mật khẩu
          </button>
        </div>

        {banner && (
          <div
            className={`mt-4 flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-bold ${
              banner.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {banner.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {tab === 'profile' ? (
          <form onSubmit={(e) => void handleUpdateProfile(e)} className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Họ và tên hiển thị *</label>
              <input
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="vnsg-glass-input w-full rounded-xl px-3.5 py-2.5 text-xs text-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-500">Gmail đăng nhập</label>
                <input
                  readOnly
                  value={user.email}
                  className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-2 font-mono text-xs text-slate-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-500">Mã tổ chức</label>
                <input
                  readOnly
                  value={user.tenantCode}
                  className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-2 font-mono text-xs font-bold text-slate-600"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={busy}
                className="vnsg-cobalt-btn rounded-full px-5 py-2 text-xs font-bold disabled:opacity-60"
              >
                {busy ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleChangePassword(e)} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Mật khẩu hiện tại *</label>
              <div className="relative">
                <input
                  type={showCur ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="vnsg-glass-input w-full rounded-xl py-2.5 pl-3.5 pr-9 text-xs text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowCur((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Hiện mật khẩu hiện tại"
                >
                  {showCur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Mật khẩu mới (≥ 8 ký tự, Hoa + Thường + Số) *
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="vnsg-glass-input w-full rounded-xl py-2.5 pl-3.5 pr-9 text-xs text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Hiện mật khẩu mới"
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Nhập lại mật khẩu mới *</label>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="vnsg-glass-input w-full rounded-xl py-2.5 pl-3.5 pr-9 text-xs text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Hiện mật khẩu xác nhận"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={busy}
                className="vnsg-cobalt-btn rounded-full px-5 py-2 text-xs font-bold disabled:opacity-60"
              >
                {busy ? 'Đang đổi mật khẩu...' : 'Xác nhận đổi mật khẩu'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
