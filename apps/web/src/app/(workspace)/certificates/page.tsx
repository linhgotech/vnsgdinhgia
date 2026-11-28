'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { VnsgUserRole } from '@valuos/shared-types';
import {
  Award,
  ShieldCheck,
  ShieldAlert,
  QrCode,
  KeyRound,
  Plus,
  CheckCircle2,
  Users,
  UserPlus,
  Lock,
  Unlock,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface CertListItem {
  id: string;
  certificateNumber: string;
  verificationCode: string;
  qrEd25519Signature: string;
  validUntil: string;
  wormRetentionUntil: string;
  concludedValueVnd: string;
  status: string;
  valuationCase?: { caseCode: string; assetName: string; clientName: string };
  appraiserLicense?: { licenseNumber: string };
}

interface LicenseItem {
  id: string;
  licenseNumber: string;
  mofRegistrationYear: number;
  validFrom: string;
  validTo: string;
  status: string;
  user?: { fullName: string; email: string };
}

interface ConflictItem {
  id: string;
  entityName: string;
  identifierType: string;
  identifierHashPreview: string;
  conflictCategory: string;
  legalReason: string;
}

interface ManagedUserItem {
  id: string;
  email: string;
  fullName: string;
  role: VnsgUserRole;
  isActive: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  appraiserLicenses?: Array<{
    id: string;
    licenseNumber: string;
    status: string;
    validTo: string;
  }>;
}

const ALL_RBAC_ROLES: Array<{ value: VnsgUserRole; label: string; badge: string }> = [
  { value: 'SUPER_ADMIN', label: 'Quản trị Hệ thống (SUPER_ADMIN)', badge: 'bg-slate-900 text-amber-300' },
  { value: 'DIRECTOR', label: 'Giám đốc Doanh nghiệp TĐG (DIRECTOR)', badge: 'bg-amber-100 text-amber-900' },
  { value: 'LICENSED_APPRAISER', label: 'Thẩm định viên Thẻ BTC (LICENSED_APPRAISER)', badge: 'bg-blue-100 text-blue-800' },
  { value: 'QC_MANAGER', label: 'Trưởng phòng QA/QC (QC_MANAGER)', badge: 'bg-violet-100 text-violet-800' },
  { value: 'APPRAISER_STAFF', label: 'Chuyên viên Thẩm định (APPRAISER_STAFF)', badge: 'bg-sky-100 text-sky-800' },
  { value: 'CS_ADMIN', label: 'Điều phối & Tiếp nhận CS (CS_ADMIN)', badge: 'bg-emerald-100 text-emerald-800' },
  { value: 'CLIENT_BANK', label: 'Đối tác Ngân hàng / KH (CLIENT_BANK)', badge: 'bg-slate-100 text-slate-700' },
];

export default function CertificatesAndGovernancePage() {
  const { user, canManageGovernance, canManageUsers, hasRole } = useRbac();
  const [tab, setTab] = useState<'certs' | 'licenses' | 'conflicts' | 'users' | 'mfa'>('certs');
  const [certs, setCerts] = useState<CertListItem[]>([]);
  const [licenses, setLicenses] = useState<LicenseItem[]>([]);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [managedUsers, setManagedUsers] = useState<ManagedUserItem[]>([]);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New User RBAC form
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<VnsgUserRole>('APPRAISER_STAFF');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [userBusyId, setUserBusyId] = useState<string | null>(null);

  // New MOF License form
  const [licNumber, setLicNumber] = useState('');
  const [licYear, setLicYear] = useState('2026');
  const [licIssued, setLicIssued] = useState('2024-01-15');
  const [licValidFrom, setLicValidFrom] = useState('2026-01-01');
  const [licValidTo, setLicValidTo] = useState('2028-12-31');

  // New Conflict Entity form
  const [confName, setConfName] = useState('');
  const [confIdType, setConfIdType] = useState<'MST' | 'CCCD' | 'PASSPORT'>('MST');
  const [confIdValue, setConfIdValue] = useState('');
  const [confCategory, setConfCategory] = useState('SHAREHOLDER_RELATED');
  const [confReason, setConfReason] = useState('');

  // MFA Setup
  const [mfaSetup, setMfaSetup] = useState<{ secretBase32: string; otpauthUri: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const loadAll = useCallback(async () => {
    const [cRes, lRes, cfRes, uRes] = await Promise.all([
      vnsgApiRequest<CertListItem[]>('/certificates').catch(() => []),
      vnsgApiRequest<LicenseItem[]>('/governance/licenses').catch(() => []),
      vnsgApiRequest<ConflictItem[]>('/governance/conflicts').catch(() => []),
      canManageUsers
        ? vnsgApiRequest<ManagedUserItem[]>('/governance/users').catch(() => [])
        : Promise.resolve([]),
    ]);
    setCerts(cRes);
    setLicenses(lRes);
    setConflicts(cfRes);
    setManagedUsers(uRes);
  }, [canManageUsers]);

  useEffect(() => {
    if (!user) return;
    void loadAll();
  }, [user, loadAll]);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setUserBusyId('CREATE');
    try {
      await vnsgApiRequest('/governance/users', {
        method: 'POST',
        body: {
          fullName: newUserName.trim(),
          email: newUserEmail.trim().toLowerCase(),
          role: newUserRole,
          password: newUserPassword,
        },
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setBanner({
        type: 'success',
        text: 'Đã cấp tài khoản phân quyền RBAC mới thành công và ghi nhận chuỗi kiểm toán SHA-256!',
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể tạo tài khoản người dùng.',
      });
    } finally {
      setUserBusyId(null);
    }
  }

  async function handleUpdateUser(
    targetId: string,
    payload: { role?: VnsgUserRole; isActive?: boolean },
  ) {
    setBanner(null);
    setUserBusyId(targetId);
    try {
      await vnsgApiRequest(`/governance/users/${targetId}`, {
        method: 'PATCH',
        body: payload,
      });
      setBanner({
        type: 'success',
        text: 'Đã cập nhật phân quyền / trạng thái tài khoản và thu hồi phiên cũ thành công.',
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể cập nhật tài khoản.',
      });
    } finally {
      setUserBusyId(null);
    }
  }

  async function handleCreateLicense(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await vnsgApiRequest('/governance/licenses', {
        method: 'POST',
        body: {
          licenseNumber: licNumber.trim(),
          mofRegistrationYear: Number(licYear),
          issuedDateIso: new Date(`${licIssued}T00:00:00.000Z`).toISOString(),
          validFromIso: new Date(`${licValidFrom}T00:00:00.000Z`).toISOString(),
          validToIso: new Date(`${licValidTo}T00:00:00.000Z`).toISOString(),
        },
      });
      setLicNumber('');
      setBanner({ type: 'success', text: 'Đã đăng ký Thẻ Thẩm định viên hành nghề (NĐ 78/2024/NĐ-CP)!' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof VnsgApiError ? err.message : 'Lỗi đăng ký thẻ TĐV.' });
    }
  }

  async function handleCreateConflict(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await vnsgApiRequest('/governance/conflicts', {
        method: 'POST',
        body: {
          entityName: confName.trim(),
          identifierType: confIdType,
          identifierValue: confIdValue.trim(),
          conflictCategory: confCategory,
          legalReason: confReason.trim(),
        },
      });
      setConfName('');
      setConfIdValue('');
      setConfReason('');
      setBanner({
        type: 'success',
        text: 'Đã mã hóa AES-256-GCM và thêm đối tượng Xung đột lợi ích vào bộ lọc Hard Gate Stage 1!',
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof VnsgApiError ? err.message : 'Lỗi thêm đối tượng XĐLI.' });
    }
  }

  async function handleStartMfa() {
    setBanner(null);
    try {
      const res = await vnsgApiRequest<{ secretBase32: string; otpauthUri: string }>('/auth/mfa/setup', {
        method: 'POST',
      });
      setMfaSetup(res);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof VnsgApiError ? err.message : 'Không thể khởi tạo MFA.' });
    }
  }

  async function handleEnableMfa(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await vnsgApiRequest('/auth/mfa/enable', {
        method: 'POST',
        body: { totpCode: mfaCode.trim() },
      });
      setBanner({
        type: 'success',
        text: 'Đã kích hoạt bảo mật 2 lớp MFA TOTP thành công! Bạn đã sẵn sàng ký số Chứng thư Tầng 3.',
      });
      setMfaSetup(null);
      setMfaCode('');
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof VnsgApiError ? err.message : 'Mã TOTP không khớp.' });
    }
  }

  return (
    <AppShell
      requireAuth
      title="Chứng thư WORM 10 Năm, Pháp chế NĐ 78 & Bảo mật Tài khoản"
      subtitle="Quản trị Chứng thư QR Ed25519 • Thẻ Thẩm định viên Bộ Tài chính • Danh sách Xung đột lợi ích • MFA TOTP"
    >
      <div className="space-y-5">
        <div className="vnsg-glass-card flex flex-wrap gap-2 rounded-2xl p-2">
          {[
            { id: 'certs', label: `Chứng thư WORM (${certs.length})`, icon: Award },
            { id: 'licenses', label: `Thẻ TĐV NĐ 78 (${licenses.length})`, icon: ShieldCheck },
            { id: 'conflicts', label: `Xung đột Lợi ích (${conflicts.length})`, icon: ShieldAlert },
            ...(canManageUsers
              ? [{ id: 'users', label: `Quản lý User & RBAC (${managedUsers.length})`, icon: Users }]
              : []),
            { id: 'mfa', label: 'MFA TOTP & Quyền RBAC', icon: KeyRound },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                  tab === item.id ? 'vnsg-cobalt-btn' : 'text-slate-600 hover:bg-white/80'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {banner && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-bold ${
              banner.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* TAB 1: CERTIFICATES */}
        {tab === 'certs' && (
          <div className="vnsg-glass-card space-y-3 rounded-[24px] p-5">
            {certs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Chưa có Chứng thư nào được phát hành. Vào từng Hồ sơ ➔ Tab QA 3 Tầng &amp; Ký số để
                phát hành Chứng thư.
              </p>
            ) : (
              certs.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/90 bg-white/80 p-4 text-xs"
                >
                  <div>
                    <p className="font-mono text-sm font-black text-[#2f6fed]">
                      {c.certificateNumber} • {c.status}
                    </p>
                    <p className="mt-0.5 font-bold text-slate-900">
                      {c.valuationCase?.assetName ?? c.verificationCode}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      Mã QR: <strong>{c.verificationCode}</strong> • Thẻ TĐV:{' '}
                      {c.appraiserLicense?.licenseNumber} • Hiệu lực đến: {c.validUntil.slice(0, 10)} •
                      WORM đến: {c.wormRetentionUntil.slice(0, 10)}
                    </p>
                  </div>
                  <Link
                    href={`/verify/${encodeURIComponent(c.verificationCode)}?sig=${encodeURIComponent(c.qrEd25519Signature)}`}
                    className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                  >
                    <QrCode className="h-4 w-4" />
                    Xác thực QR
                  </Link>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 2: MOF APPRAISER LICENSES (NĐ 78/2024) */}
        {tab === 'licenses' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {hasRole('LICENSED_APPRAISER', 'DIRECTOR') && (
              <form
                onSubmit={(e) => void handleCreateLicense(e)}
                className="vnsg-glass-card space-y-3 rounded-[24px] p-5 lg:col-span-5"
              >
                <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                  <Plus className="h-4 w-4 text-[#2f6fed]" />
                  Đăng ký Thẻ TĐV Hành nghề (NĐ 78/2024)
                </h2>
                <div>
                  <label className="text-xs font-bold text-slate-700">Số thẻ Thẩm định viên *</label>
                  <input required value={licNumber} onChange={(e) => setLicNumber(e.target.value)} placeholder="VD: XIII18.1234" className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-bold text-slate-700">Năm ĐK Bộ TC</label>
                    <input type="number" value={licYear} onChange={(e) => setLicYear(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Ngày cấp</label>
                    <input type="date" value={licIssued} onChange={(e) => setLicIssued(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Hiệu lực từ</label>
                    <input type="date" value={licValidFrom} onChange={(e) => setLicValidFrom(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Hiệu lực đến</label>
                    <input type="date" value={licValidTo} onChange={(e) => setLicValidTo(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs" />
                  </div>
                </div>
                <button type="submit" className="vnsg-cobalt-btn w-full rounded-full py-2.5 text-xs font-bold">
                  Lưu Thẻ TĐV Hành nghề
                </button>
              </form>
            )}

            <div className="vnsg-glass-card space-y-2.5 rounded-[24px] p-5 lg:col-span-7">
              <h2 className="text-sm font-extrabold text-slate-900">Danh sách Thẻ TĐV của Doanh nghiệp</h2>
              {licenses.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Chưa có thẻ TĐV nào được đăng ký.</p>
              ) : (
                licenses.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-2xl bg-white/80 p-3.5 text-xs">
                    <div>
                      <p className="font-mono font-extrabold text-[#2f6fed]">{l.licenseNumber}</p>
                      <p className="text-slate-700">{l.user?.fullName} • Năm ĐK: {l.mofRegistrationYear}</p>
                      <p className="text-[11px] text-slate-500">
                        Hiệu lực: {l.validFrom.slice(0, 10)} ➔ {l.validTo.slice(0, 10)}
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-700">
                      {l.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 3: CONFLICT-OF-INTEREST REGISTRY (LAW 16/2023) */}
        {tab === 'conflicts' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {canManageGovernance && (
              <form
                onSubmit={(e) => void handleCreateConflict(e)}
                className="vnsg-glass-card space-y-3 rounded-[24px] p-5 lg:col-span-5"
              >
                <h2 className="text-sm font-extrabold text-slate-900">
                  Thêm Đối tượng Xung đột Lợi ích (Luật Giá 16/2023)
                </h2>
                <input required value={confName} onChange={(e) => setConfName(e.target.value)} placeholder="Tên cá nhân / tổ chức liên quan *" className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs" />
                <div className="grid grid-cols-3 gap-2">
                  <select value={confIdType} onChange={(e) => setConfIdType(e.target.value as typeof confIdType)} className="vnsg-glass-input rounded-xl px-2 py-2 text-xs">
                    <option value="MST">MST</option>
                    <option value="CCCD">CCCD</option>
                    <option value="PASSPORT">Hộ chiếu</option>
                  </select>
                  <input required minLength={6} value={confIdValue} onChange={(e) => setConfIdValue(e.target.value)} placeholder="Số MST / CCCD *" className="vnsg-glass-input col-span-2 rounded-xl px-3 py-2 font-mono text-xs" />
                </div>
                <input required value={confCategory} onChange={(e) => setConfCategory(e.target.value)} placeholder="Nhóm quan hệ (VD: SHAREHOLDER_RELATED)" className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs" />
                <textarea required minLength={10} rows={2} value={confReason} onChange={(e) => setConfReason(e.target.value)} placeholder="Lý do pháp lý chặn xung đột lợi ích (≥ 10 ký tự) *" className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs" />
                <button type="submit" className="vnsg-cobalt-btn w-full rounded-full py-2.5 text-xs font-bold">
                  Mã hóa &amp; Thêm vào Bộ lọc Hard Gate
                </button>
              </form>
            )}

            <div className="vnsg-glass-card space-y-2.5 rounded-[24px] p-5 lg:col-span-7">
              <h2 className="text-sm font-extrabold text-slate-900">
                Danh sách Đang khóa Xung đột Lợi ích (Băm SHA-256)
              </h2>
              {conflicts.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Chưa có đối tượng nào trong danh sách chặn.</p>
              ) : (
                conflicts.map((cf) => (
                  <div key={cf.id} className="rounded-2xl bg-white/80 p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-slate-900">{cf.entityName}</p>
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-rose-700">
                        {cf.identifierType} • {cf.identifierHashPreview}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600">{cf.legalReason}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 4: RBAC USER MANAGEMENT (DIRECTOR & SUPER_ADMIN) */}
        {tab === 'users' && canManageUsers && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <form
              onSubmit={(e) => void handleCreateUser(e)}
              className="vnsg-glass-card space-y-3 rounded-[24px] p-5 lg:col-span-5"
            >
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <UserPlus className="h-4 w-4 text-[#2f6fed]" />
                Cấp Tài khoản Nhân sự / Đối tác theo Phân quyền
              </h2>
              <p className="text-[11px] text-slate-500">
                Mọi thao tác tạo mới, nâng/hạ quyền hoặc khóa tài khoản đều tự động thu hồi phiên cũ
                và ghi nhận bất biến vào chuỗi SHA-256 Audit Chain.
              </p>
              <div>
                <label className="text-xs font-bold text-slate-700">Họ và tên *</label>
                <input
                  required
                  minLength={2}
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Nguyễn Minh Khôi"
                  className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Địa chỉ Gmail (@gmail.com) *</label>
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="nhansu.dinhgia@gmail.com"
                  className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Cấp vai trò phân quyền (RBAC) *</label>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as VnsgUserRole)}
                  className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  {ALL_RBAC_ROLES.filter(
                    (r) => r.value !== 'SUPER_ADMIN' || user?.role === 'SUPER_ADMIN',
                  ).map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">
                  Mật khẩu khởi tạo (≥ 8 ký tự, Hoa/Thường/Số) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Nhập mật khẩu mạnh..."
                  className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={userBusyId === 'CREATE'}
                className="vnsg-cobalt-btn w-full rounded-full py-2.5 text-xs font-bold disabled:opacity-60"
              >
                {userBusyId === 'CREATE' ? 'Đang khởi tạo...' : 'Tạo tài khoản & Cấp quyền ngay'}
              </button>
            </form>

            <div className="vnsg-glass-card space-y-2.5 rounded-[24px] p-5 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Danh sách Nhân sự &amp; Tài khoản Phân quyền ({managedUsers.length})
                </h2>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 font-mono text-[10px] font-bold text-[#2f6fed]">
                  {user?.tenantCode}
                </span>
              </div>

              {managedUsers.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Chưa tải được danh sách người dùng trong tổ chức.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {managedUsers.map((u) => {
                    const roleMeta =
                      ALL_RBAC_ROLES.find((r) => r.value === u.role) ?? ALL_RBAC_ROLES[4];
                    const isSelf = u.id === user?.id;
                    const lockedByTier =
                      u.role === 'SUPER_ADMIN' && user?.role !== 'SUPER_ADMIN';
                    const isBusy = userBusyId === u.id;
                    return (
                      <div
                        key={u.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs ${
                          u.isActive
                            ? 'border-white/90 bg-white/80'
                            : 'border-rose-200/80 bg-rose-50/60 opacity-85'
                        }`}
                      >
                        <div className="min-w-[200px] flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-slate-900">{u.fullName}</p>
                            {isSelf && (
                              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-[#2f6fed]">
                                Đang đăng nhập
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                u.isActive
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {u.isActive ? 'Hoạt động' : 'Đã khóa'}
                            </span>
                            {u.mfaEnabled && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                MFA 2FA
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-600">{u.email}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                            <span className={`rounded-full px-2 py-0.5 font-bold ${roleMeta.badge}`}>
                              {u.role}
                            </span>
                            {u.appraiserLicenses && u.appraiserLicenses.length > 0 && (
                              <span className="font-mono font-bold text-[#8c672b]">
                                Thẻ BTC: {u.appraiserLicenses[0].licenseNumber}
                              </span>
                            )}
                            {u.lastLoginAt && (
                              <span>Đăng nhập cuối: {u.lastLoginAt.slice(0, 16).replace('T', ' ')}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Vai trò của ${u.fullName}`}
                            disabled={isSelf || lockedByTier || isBusy}
                            value={u.role}
                            onChange={(e) =>
                              void handleUpdateUser(u.id, { role: e.target.value as VnsgUserRole })
                            }
                            className="vnsg-glass-input rounded-xl px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50"
                          >
                            {ALL_RBAC_ROLES.filter(
                              (r) =>
                                r.value !== 'SUPER_ADMIN' ||
                                user?.role === 'SUPER_ADMIN' ||
                                u.role === 'SUPER_ADMIN',
                            ).map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.value}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isSelf || lockedByTier || isBusy}
                            onClick={() => void handleUpdateUser(u.id, { isActive: !u.isActive })}
                            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-40 ${
                              u.isActive
                                ? 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
                                : 'border border-emerald-200 bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                          >
                            {u.isActive ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                            {u.isActive ? 'Khóa' : 'Mở'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: MFA TOTP & RBAC PERMISSIONS */}
        {tab === 'mfa' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="vnsg-glass-card space-y-4 rounded-[24px] p-6">
              <h2 className="text-sm font-extrabold text-slate-900">
                Xác thực 2 lớp MFA TOTP (Google Authenticator)
              </h2>
              <p className="text-xs text-slate-600">
                Bắt buộc đối với Giám đốc và Thẩm định viên hành nghề khi ký số phát hành Chứng thư
                hoặc cấp lệnh miễn trừ tài liệu có điều kiện.
              </p>

              {!mfaSetup ? (
                <button
                  type="button"
                  onClick={() => void handleStartMfa()}
                  className="vnsg-cobalt-btn rounded-full px-5 py-2.5 text-xs font-bold"
                >
                  Khởi tạo bí mật MFA TOTP mới
                </button>
              ) : (
                <form onSubmit={(e) => void handleEnableMfa(e)} className="space-y-3 rounded-2xl bg-white/80 p-4 text-xs">
                  <p className="font-bold text-[#1d4ed8]">
                    Nhập khóa Base32 sau vào ứng dụng Google Authenticator / Microsoft Authenticator:
                  </p>
                  <p className="rounded-xl bg-slate-900 p-3 font-mono text-sm font-bold tracking-widest text-amber-300">
                    {mfaSetup.secretBase32}
                  </p>
                  <input
                    required
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Nhập mã 6 số hiển thị trên app Authenticator"
                    className="vnsg-glass-input w-full rounded-xl px-3.5 py-2.5 font-mono text-sm font-bold"
                  />
                  <button type="submit" className="vnsg-cobalt-btn w-full rounded-full py-2.5 text-xs font-bold">
                    Xác nhận &amp; Kích hoạt MFA TOTP
                  </button>
                </form>
              )}
            </div>

            <div className="vnsg-glass-card rounded-[24px] p-6">
              <h2 className="text-sm font-extrabold text-slate-900">
                Ma trận Phân quyền RBAC của tài khoản hiện tại
              </h2>
              <p className="mt-1 text-xs font-bold text-[#8c672b]">
                {user?.permissions?.roleLabelVi} ({user?.role})
              </p>
              <ul className="mt-4 space-y-2 text-xs">
                {[
                  { label: 'Khởi tạo Hồ sơ & Quét XĐLI Stage 1', ok: user?.permissions?.canCreateCase },
                  { label: 'Duyệt / Từ chối Checklist Stage 2', ok: user?.permissions?.canVerifyChecklist },
                  { label: 'Miễn trừ tài liệu có điều kiện (Giám đốc)', ok: user?.permissions?.canWaiveChecklist },
                  { label: 'Khảo sát Hiện trường Offline PWA Stage 3', ok: user?.permissions?.canSubmitFieldSurvey },
                  { label: 'Quản lý Tài sản so sánh & GIS TT 31', ok: user?.permissions?.canManageComparables },
                  { label: 'Lập & Chốt Bảng tính No-Excel Decimal', ok: user?.permissions?.canEvaluateCalculation },
                  { label: 'Soát xét QA Tầng 2 độc lập (SoD)', ok: user?.permissions?.canApproveQaTier2 },
                  { label: 'Ký số & Phát hành Chứng thư NĐ 78', ok: user?.permissions?.canIssueCertificate },
                ].map((perm) => (
                  <li key={perm.label} className="flex items-center justify-between rounded-xl bg-white/75 px-3 py-2">
                    <span className="font-medium text-slate-700">{perm.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        perm.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {perm.ok && <CheckCircle2 className="h-3 w-3" />}
                      {perm.ok ? 'ĐƯỢC PHÉP' : 'GIỚI HẠN'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
