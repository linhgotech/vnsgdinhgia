'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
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
  Trash2,
  Eye,
  EyeOff,
  Search,
  Crown,
  Copy,
  Check,
  Building2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { SearchableSelect } from '@/components/ui/searchable-select';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { useRbac } from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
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
  { value: 'ROOT_ADMIN', label: 'Quản trị Tối cao (ROOT_ADMIN)', badge: 'bg-gradient-to-r from-[#7a5010] to-[#c58e24] text-white' },
  { value: 'SUPER_ADMIN', label: 'Quản trị Hệ thống (SUPER_ADMIN)', badge: 'bg-slate-900 text-amber-300' },
  { value: 'DIRECTOR', label: 'Giám đốc Doanh nghiệp TĐG (DIRECTOR)', badge: 'bg-amber-100 text-amber-900' },
  { value: 'DEPUTY_DIRECTOR', label: 'Phó Giám đốc Doanh nghiệp TĐG (DEPUTY_DIRECTOR)', badge: 'bg-amber-50 text-amber-800' },
  { value: 'LICENSED_APPRAISER', label: 'Thẩm định viên Thẻ BTC (LICENSED_APPRAISER)', badge: 'bg-blue-100 text-blue-800' },
  { value: 'QC_MANAGER', label: 'Trưởng phòng QA/QC (QC_MANAGER)', badge: 'bg-violet-100 text-violet-800' },
  { value: 'APPRAISER_STAFF', label: 'Chuyên viên Thẩm định (APPRAISER_STAFF)', badge: 'bg-sky-100 text-sky-800' },
  { value: 'CS_ADMIN', label: 'Điều phối & Tiếp nhận CS (CS_ADMIN)', badge: 'bg-emerald-100 text-emerald-800' },
  { value: 'CLIENT_BANK', label: 'Đối tác Ngân hàng / KH (CLIENT_BANK)', badge: 'bg-slate-100 text-slate-700' },
];

const OWNER_CREATABLE_ROLES = ALL_RBAC_ROLES.filter((r) =>
  ['DEPUTY_DIRECTOR', 'LICENSED_APPRAISER', 'QC_MANAGER', 'APPRAISER_STAFF', 'CS_ADMIN', 'CLIENT_BANK'].includes(
    r.value,
  ),
);

export default function CertificatesAndGovernancePage() {
  const {
    user,
    isRootAdmin,
    isSuperAdmin,
    canManageGovernance,
    canManageUsers,
    canCreateOrgUsers,
    canDisableUsersOnly,
    hasRole,
  } = useRbac();
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [tab, setTab] = useState<'certs' | 'licenses' | 'conflicts' | 'users' | 'mfa'>('certs');
  const [certs, setCerts] = useState<CertListItem[]>([]);
  const [licenses, setLicenses] = useState<LicenseItem[]>([]);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [managedUsers, setManagedUsers] = useState<ManagedUserItem[]>([]);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters per tab
  const [certSearch, setCertSearch] = useState('');
  const [certStatusFilter, setCertStatusFilter] = useState('ALL');
  const [licSearch, setLicSearch] = useState('');
  const [confSearch, setConfSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState('ALL');

  // New User RBAC form (ROOT_ADMIN + DIRECTOR/DEPUTY_DIRECTOR for own org)
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<VnsgUserRole>('APPRAISER_STAFF');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showNewUserPw, setShowNewUserPw] = useState(false);
  const [userBusyId, setUserBusyId] = useState<string | null>(null);
  const [lastCreatedCreds, setLastCreatedCreds] = useState<{
    fullName: string;
    email: string;
    password: string;
    role: string;
    tenantCode: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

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
    if (typeof window !== 'undefined') {
      const requestedTab = new URLSearchParams(window.location.search).get('tab');
      if (requestedTab === 'users' && canManageUsers) {
        setTab('users');
      }
    }
  }, [user, loadAll, canManageUsers]);

  const filteredCerts = useMemo(() => {
    const q = certSearch.trim().toLowerCase();
    return certs.filter((c) => {
      if (certStatusFilter !== 'ALL' && c.status !== certStatusFilter) return false;
      if (
        q &&
        !`${c.certificateNumber} ${c.verificationCode} ${c.valuationCase?.assetName ?? ''} ${c.valuationCase?.clientName ?? ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [certs, certSearch, certStatusFilter]);

  const filteredLicenses = useMemo(() => {
    const q = licSearch.trim().toLowerCase();
    if (!q) return licenses;
    return licenses.filter((l) =>
      `${l.licenseNumber} ${l.user?.fullName ?? ''} ${l.status}`.toLowerCase().includes(q),
    );
  }, [licenses, licSearch]);

  const filteredConflicts = useMemo(() => {
    const q = confSearch.trim().toLowerCase();
    if (!q) return conflicts;
    return conflicts.filter((cf) =>
      `${cf.entityName} ${cf.conflictCategory} ${cf.legalReason}`.toLowerCase().includes(q),
    );
  }, [conflicts, confSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return managedUsers.filter((u) => {
      if (userRoleFilter !== 'ALL' && u.role !== userRoleFilter) return false;
      if (userStatusFilter === 'ACTIVE' && !u.isActive) return false;
      if (userStatusFilter === 'DISABLED' && u.isActive) return false;
      if (q && !`${u.fullName} ${u.email} ${u.role}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [managedUsers, userSearch, userRoleFilter, userStatusFilter]);

  const certPagination = usePaginatedList(filteredCerts, 10);
  const licPagination = usePaginatedList(filteredLicenses, 10);
  const confPagination = usePaginatedList(filteredConflicts, 10);
  const userPagination = usePaginatedList(filteredUsers, 10);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setLastCreatedCreds(null);
    setUserBusyId('CREATE');
    try {
      const cleanedEmail = newUserEmail.trim().toLowerCase();
      const createdName = newUserName.trim();
      const createdPassword = newUserPassword;
      await vnsgApiRequest('/governance/users', {
        method: 'POST',
        body: {
          fullName: createdName,
          email: cleanedEmail,
          role: newUserRole,
          password: createdPassword,
        },
      });
      setLastCreatedCreds({
        fullName: createdName,
        email: cleanedEmail,
        password: createdPassword,
        role: ALL_RBAC_ROLES.find((r) => r.value === newUserRole)?.label ?? newUserRole,
        tenantCode: user?.tenantCode ?? '',
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setBanner({
        type: 'success',
        text: `Đã tạo tài khoản thành công cho tổ chức ${user?.tenantCode ?? ''}! Hãy gửi Mã tổ chức & thông tin đăng nhập cho nhân sự.`,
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

  async function handleCopyCreatedCreds() {
    if (!lastCreatedCreds) return;
    const text = [
      `THÔNG TIN ĐĂNG NHẬP HỆ THỐNG ĐỊNH GIÁ TỰ ĐỘNG TOÀN TRÌNH`,
      `- Tổ chức: ${user?.tenantName ?? ''}`,
      `- Mã tổ chức: ${lastCreatedCreds.tenantCode}`,
      `- Họ tên: ${lastCreatedCreds.fullName}`,
      `- Vai trò phân quyền: ${lastCreatedCreds.role}`,
      `- Gmail đăng nhập: ${lastCreatedCreds.email}`,
      `- Mật khẩu khởi tạo: ${lastCreatedCreds.password}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      window.setTimeout(() => setCopiedCreds(false), 1800);
    } catch {
      // ignore clipboard errors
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
        text:
          payload.isActive === false
            ? 'Đã vô hiệu hóa tài khoản và thu hồi ngay các phiên đăng nhập cũ.'
            : 'Đã cập nhật phân quyền / trạng thái tài khoản thành công.',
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

  async function handleDeleteUser(u: ManagedUserItem) {
    setBanner(null);
    setUserBusyId(u.id);
    try {
      const res = await vnsgApiRequest<{ deleted: boolean; deactivated: boolean }>(
        `/governance/users/${u.id}`,
        { method: 'DELETE' },
      );
      setBanner({
        type: 'success',
        text: res.deleted
          ? `Root Admin đã xóa tài khoản ${u.email} khỏi hệ thống.`
          : `Tài khoản ${u.email} có hồ sơ lưu trữ 10 năm nên đã được vô hiệu hóa vĩnh viễn an toàn.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể xóa tài khoản.',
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
      title="Chứng thư WORM 10 Năm, Pháp chế NĐ 78 & Quản lý Tài khoản"
      subtitle="Quản trị Chứng thư QR Ed25519 • Thẻ Thẩm định viên Bộ Tài chính • Danh sách Xung đột lợi ích • Quản trị User & MFA"
    >
      <div className="space-y-5">
        <div className="vnsg-glass-card flex flex-wrap gap-2 rounded-2xl p-2">
          {[
            { id: 'certs', label: `Chứng thư WORM (${certs.length})`, icon: Award },
            { id: 'licenses', label: `Thẻ TĐV NĐ 78 (${licenses.length})`, icon: ShieldCheck },
            { id: 'conflicts', label: `Xung đột Lợi ích (${conflicts.length})`, icon: ShieldAlert },
            ...(canManageUsers
              ? [{ id: 'users', label: `Quản lý User (${managedUsers.length})`, icon: Users }]
              : []),
            { id: 'mfa', label: 'MFA TOTP & Quyền', icon: KeyRound },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  pulseStepTransition();
                  setTab(item.id as typeof tab);
                }}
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
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  placeholder="Tìm số chứng thư, mã QR, tên tài sản..."
                  className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                />
              </div>
              <div className="w-44">
                <SearchableSelect
                  value={certStatusFilter}
                  onChange={setCertStatusFilter}
                  searchPlaceholder="Trạng thái..."
                  options={[
                    { value: 'ALL', label: 'Mọi trạng thái' },
                    { value: 'ISSUED', label: 'Đã phát hành (ISSUED)' },
                    { value: 'EXPIRED', label: 'Hết hiệu lực' },
                    { value: 'REVOKED', label: 'Đã thu hồi' },
                  ]}
                />
              </div>
            </div>

            {certPagination.pageItems.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Chưa có Chứng thư nào phù hợp bộ lọc. Vào từng Hồ sơ ➔ Tab QA 3 Tầng &amp; Ký số để
                phát hành Chứng thư.
              </p>
            ) : (
              certPagination.pageItems.map((c) => (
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

            <DataTablePagination
              totalItems={certPagination.totalItems}
              page={certPagination.page}
              pageSize={certPagination.pageSize}
              onPageChange={certPagination.setPage}
              onPageSizeChange={certPagination.setPageSize}
            />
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
                    <label className="mb-1 block text-xs font-bold text-slate-700">Ngày cấp</label>
                    <GlassDatePicker
                      required
                      value={licIssued}
                      onChange={setLicIssued}
                      ariaLabel="Ngày cấp Thẻ TĐV"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Hiệu lực từ</label>
                    <GlassDatePicker
                      required
                      value={licValidFrom}
                      onChange={setLicValidFrom}
                      ariaLabel="Hiệu lực từ"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Hiệu lực đến</label>
                    <GlassDatePicker
                      required
                      value={licValidTo}
                      onChange={setLicValidTo}
                      minDate={licValidFrom}
                      ariaLabel="Hiệu lực đến"
                    />
                  </div>
                </div>
                <button type="submit" className="vnsg-cobalt-btn w-full rounded-full py-2.5 text-xs font-bold">
                  Lưu Thẻ TĐV Hành nghề
                </button>
              </form>
            )}

            <div className="vnsg-glass-card space-y-3 rounded-[24px] p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-slate-900">Danh sách Thẻ TĐV của Doanh nghiệp</h2>
                <input
                  value={licSearch}
                  onChange={(e) => setLicSearch(e.target.value)}
                  placeholder="Tìm số thẻ, tên TĐV..."
                  className="vnsg-glass-input w-56 rounded-xl px-3 py-1.5 text-xs"
                />
              </div>
              {licPagination.pageItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Chưa có thẻ TĐV nào phù hợp.</p>
              ) : (
                licPagination.pageItems.map((l) => (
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
              <DataTablePagination
                totalItems={licPagination.totalItems}
                page={licPagination.page}
                pageSize={licPagination.pageSize}
                onPageChange={licPagination.setPage}
                onPageSizeChange={licPagination.setPageSize}
              />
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
                  <SearchableSelect
                    value={confIdType}
                    onChange={(val) => setConfIdType(val as typeof confIdType)}
                    searchPlaceholder="Loại..."
                    options={[
                      { value: 'MST', label: 'MST' },
                      { value: 'CCCD', label: 'CCCD' },
                      { value: 'PASSPORT', label: 'Hộ chiếu' },
                    ]}
                  />
                  <input required minLength={6} value={confIdValue} onChange={(e) => setConfIdValue(e.target.value)} placeholder="Số MST / CCCD *" className="vnsg-glass-input col-span-2 rounded-xl px-3 py-2 font-mono text-xs" />
                </div>
                <input required value={confCategory} onChange={(e) => setConfCategory(e.target.value)} placeholder="Nhóm quan hệ (VD: SHAREHOLDER_RELATED)" className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs" />
                <textarea required minLength={10} rows={2} value={confReason} onChange={(e) => setConfReason(e.target.value)} placeholder="Lý do pháp lý chặn xung đột lợi ích (≥ 10 ký tự) *" className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs" />
                <button type="submit" className="vnsg-cobalt-btn w-full rounded-full py-2.5 text-xs font-bold">
                  Mã hóa &amp; Thêm vào Bộ lọc Hard Gate
                </button>
              </form>
            )}

            <div className="vnsg-glass-card space-y-3 rounded-[24px] p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Danh sách Đang khóa Xung đột Lợi ích (Băm SHA-256)
                </h2>
                <input
                  value={confSearch}
                  onChange={(e) => setConfSearch(e.target.value)}
                  placeholder="Tìm tên đối tượng, nhóm quan hệ..."
                  className="vnsg-glass-input w-56 rounded-xl px-3 py-1.5 text-xs"
                />
              </div>
              {confPagination.pageItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Chưa có đối tượng nào trong danh sách chặn.</p>
              ) : (
                confPagination.pageItems.map((cf) => (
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
              <DataTablePagination
                totalItems={confPagination.totalItems}
                page={confPagination.page}
                pageSize={confPagination.pageSize}
                onPageChange={confPagination.setPage}
                onPageSizeChange={confPagination.setPageSize}
              />
            </div>
          </div>
        )}

        {/* TAB 4: USER MANAGEMENT (ROOT_ADMIN = FULL CRUD; ORG OWNERS = CREATE STAFF & DISABLE; SUPER_ADMIN = DISABLE ONLY) */}
        {tab === 'users' && canManageUsers && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {canCreateOrgUsers ? (
              <form
                onSubmit={(e) => void handleCreateUser(e)}
                className="vnsg-glass-card space-y-3 rounded-[24px] p-5 lg:col-span-5"
              >
                <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                  {isRootAdmin ? (
                    <Crown className="h-4 w-4 text-[#c58e24]" />
                  ) : (
                    <UserPlus className="h-4 w-4 text-[#2f6fed]" />
                  )}
                  {isRootAdmin
                    ? 'Cấp Tài khoản Mới (Đặc quyền Root Admin)'
                    : 'Tạo Tài khoản Nhân sự thuộc Tổ chức'}
                </h2>
                <div className="flex items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-amber-900">
                    <Building2 className="h-3.5 w-3.5 text-[#c58e24]" />
                    Mã tổ chức cấp cho nhân viên:
                  </span>
                  <span className="font-mono font-black text-[#2f6fed]">{user?.tenantCode}</span>
                </div>

                {lastCreatedCreds && (
                  <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-emerald-800">
                        Thông tin bàn giao cho nhân sự:
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCreatedCreds()}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-800"
                      >
                        {copiedCreds ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedCreds ? 'Đã chép' : 'Sao chép'}
                      </button>
                    </div>
                    <div className="rounded-xl bg-white/90 p-2 font-mono text-[11px] text-slate-800">
                      <div>
                        Mã tổ chức: <strong className="text-[#2f6fed]">{lastCreatedCreds.tenantCode}</strong>
                      </div>
                      <div>Gmail: <strong>{lastCreatedCreds.email}</strong></div>
                      <div>Mật khẩu: <strong>{lastCreatedCreds.password}</strong></div>
                    </div>
                  </div>
                )}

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
                  <label className="mb-1 block text-xs font-bold text-slate-700">Vai trò phân quyền *</label>
                  <SearchableSelect
                    value={newUserRole}
                    onChange={(val) => setNewUserRole(val as VnsgUserRole)}
                    searchPlaceholder="Tìm nhanh vai trò..."
                    options={(isRootAdmin ? ALL_RBAC_ROLES : OWNER_CREATABLE_ROLES).map((r) => ({
                      value: r.value,
                      label: r.label,
                    }))}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">
                    Mật khẩu khởi tạo (≥ 8 ký tự, Hoa/Thường/Số) *
                  </label>
                  <div className="relative mt-1">
                    <input
                      type={showNewUserPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      placeholder="Nhập mật khẩu mạnh..."
                      className="vnsg-glass-input w-full rounded-xl py-2 pl-3 pr-9 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewUserPw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label="Hiện hoặc ẩn mật khẩu khởi tạo"
                    >
                      {showNewUserPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={userBusyId === 'CREATE'}
                  className="vnsg-cobalt-btn flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-bold disabled:opacity-60"
                >
                  <UserPlus className="h-4 w-4" />
                  {userBusyId === 'CREATE' ? 'Đang khởi tạo...' : 'Tạo tài khoản & Cấp quyền ngay'}
                </button>
              </form>
            ) : (
              <div className="vnsg-glass-card flex flex-col justify-center space-y-3 rounded-[24px] border border-amber-200 bg-amber-50/70 p-6 text-xs lg:col-span-4">
                <ShieldAlert className="h-6 w-6 text-amber-700" />
                <h2 className="text-sm font-extrabold text-amber-950">
                  Phạm vi Quyền Giám sát ({user?.role})
                </h2>
                <p className="leading-relaxed text-amber-900">
                  Tài khoản <strong>SUPER_ADMIN</strong> có quyền xem toàn bộ các tổ chức, thành
                  viên và hồ sơ trên toàn hệ thống và <strong>vô hiệu hóa</strong> khi cần thiết
                  (không có quyền tạo mới, kích hoạt lại hoặc xóa).
                </p>
                {isSuperAdmin && (
                  <Link
                    href="/organizations"
                    className="vnsg-cobalt-btn inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    Mở Quản trị Toàn Tổ chức ➔
                  </Link>
                )}
              </div>
            )}

            <div
              className={`vnsg-glass-card space-y-3 rounded-[24px] p-5 ${
                canCreateOrgUsers ? 'lg:col-span-7' : 'lg:col-span-8'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Tìm họ tên, Gmail, vai trò..."
                    className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                  />
                </div>
                <div className="w-44">
                  <SearchableSelect
                    value={userRoleFilter}
                    onChange={setUserRoleFilter}
                    searchPlaceholder="Tìm nhanh vai trò..."
                    options={[
                      { value: 'ALL', label: 'Tất cả vai trò' },
                      ...ALL_RBAC_ROLES.map((r) => ({ value: r.value, label: r.value })),
                    ]}
                  />
                </div>
                <div className="w-36">
                  <SearchableSelect
                    value={userStatusFilter}
                    onChange={setUserStatusFilter}
                    searchPlaceholder="Trạng thái..."
                    options={[
                      { value: 'ALL', label: 'Mọi trạng thái' },
                      { value: 'ACTIVE', label: 'Hoạt động' },
                      { value: 'DISABLED', label: 'Vô hiệu hóa' },
                    ]}
                  />
                </div>
              </div>

              {userPagination.pageItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Không tìm thấy tài khoản nào phù hợp bộ lọc.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {userPagination.pageItems.map((u) => {
                    const roleMeta =
                      ALL_RBAC_ROLES.find((r) => r.value === u.role) ?? ALL_RBAC_ROLES[5];
                    const isSelf = u.id === user?.id;
                    const isTargetRoot = u.role === 'ROOT_ADMIN';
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
                              {u.isActive ? 'Hoạt động' : 'Vô hiệu hóa'}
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
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {isRootAdmin && (
                            <div className="w-40">
                              <SearchableSelect
                                ariaLabel={`Vai trò của ${u.fullName}`}
                                disabled={isSelf || isBusy}
                                value={u.role}
                                onChange={(val) =>
                                  void handleUpdateUser(u.id, { role: val as VnsgUserRole })
                                }
                                searchPlaceholder="Đổi vai trò..."
                                options={ALL_RBAC_ROLES.map((r) => ({
                                  value: r.value,
                                  label: r.value,
                                }))}
                              />
                            </div>
                          )}

                          {/* Root Admin: Vô hiệu hóa / Mở lại; Quản trị viên khác: CHỈ Vô hiệu hóa */}
                          {isRootAdmin ? (
                            <>
                              <button
                                type="button"
                                disabled={isSelf || isBusy}
                                onClick={() =>
                                  void handleUpdateUser(u.id, { isActive: !u.isActive })
                                }
                                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-40 ${
                                  u.isActive
                                    ? 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                }`}
                              >
                                {u.isActive ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                                {u.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
                              </button>
                              <button
                                type="button"
                                disabled={isSelf || isBusy}
                                onClick={() => void handleDeleteUser(u)}
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Xóa
                              </button>
                            </>
                          ) : (
                            canDisableUsersOnly && (
                              <button
                                type="button"
                                disabled={isSelf || isTargetRoot || !u.isActive || isBusy}
                                onClick={() => void handleUpdateUser(u.id, { isActive: false })}
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Lock className="h-3.5 w-3.5" />
                                {u.isActive ? 'Vô hiệu hóa' : 'Đã vô hiệu hóa'}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <DataTablePagination
                totalItems={userPagination.totalItems}
                page={userPagination.page}
                pageSize={userPagination.pageSize}
                onPageChange={userPagination.setPage}
                onPageSizeChange={userPagination.setPageSize}
              />
            </div>
          </div>
        )}

        {/* TAB 5: MFA TOTP & PERMISSIONS */}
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
                Ma trận Phân quyền của tài khoản hiện tại
              </h2>
              <p className="mt-1 text-xs font-bold text-[#8c672b]">
                {user?.permissions?.roleLabelVi} ({user?.role})
              </p>
              <ul className="mt-4 space-y-2 text-xs">
                {[
                  { label: 'Quản trị Root (Thêm/Sửa/Xóa Phân hệ & Audit Log)', ok: isRootAdmin },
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
