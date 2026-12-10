'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Award,
  ShieldCheck,
  ShieldAlert,
  QrCode,
  KeyRound,
  Plus,
  CheckCircle2,
  Search,
  Ban,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import {
  ActionConfirmModal,
  type ActionConfirmConfig,
} from '@/components/ui/action-confirm-modal';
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
  issuedAt?: string;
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
  createdAt?: string;
}

function inDateRange(iso: string | undefined, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  if (!iso) return false;
  const day = iso.slice(0, 10);
  if (fromDate && day < fromDate) return false;
  if (toDate && day > toDate) return false;
  return true;
}

export default function CertificatesAndGovernancePage() {
  const { user, canManageGovernance, isOrgOwner, hasRole } = useRbac();
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [tab, setTab] = useState<'certs' | 'licenses' | 'conflicts' | 'mfa'>('certs');
  const [certs, setCerts] = useState<CertListItem[]>([]);
  const [licenses, setLicenses] = useState<LicenseItem[]>([]);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Confirm Modal (Revoke Certificate with mandatory reason textarea)
  const [revokeTarget, setRevokeTarget] = useState<CertListItem | null>(null);
  const [revokeConfig, setRevokeConfig] = useState<ActionConfirmConfig | null>(null);

  // Filters per tab (Keyword + Từ ngày – Đến ngày)
  const [certSearch, setCertSearch] = useState('');
  const [certStatusFilter, setCertStatusFilter] = useState('ALL');
  const [certFromDate, setCertFromDate] = useState('');
  const [certToDate, setCertToDate] = useState('');

  const [licSearch, setLicSearch] = useState('');
  const [licFromDate, setLicFromDate] = useState('');
  const [licToDate, setLicToDate] = useState('');

  const [confSearch, setConfSearch] = useState('');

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

  const loadAll = useCallback(async (showBar = false) => {
    if (showBar) setRefreshing(true);
    try {
      const [cRes, lRes, cfRes] = await Promise.all([
        vnsgApiRequest<CertListItem[]>('/certificates', { suppressGlobalProgress: true }).catch(() => []),
        vnsgApiRequest<LicenseItem[]>('/governance/licenses', { suppressGlobalProgress: true }).catch(() => []),
        vnsgApiRequest<ConflictItem[]>('/governance/conflicts', { suppressGlobalProgress: true }).catch(() => []),
      ]);
      setCerts(cRes);
      setLicenses(lRes);
      setConflicts(cfRes);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadAll();
  }, [user, loadAll]);

  const filteredCerts = useMemo(() => {
    const q = certSearch.trim().toLowerCase();
    return certs.filter((c) => {
      if (certStatusFilter !== 'ALL' && c.status !== certStatusFilter) return false;
      if (!inDateRange(c.issuedAt ?? c.validUntil, certFromDate, certToDate)) return false;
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
  }, [certs, certSearch, certStatusFilter, certFromDate, certToDate]);

  const filteredLicenses = useMemo(() => {
    const q = licSearch.trim().toLowerCase();
    return licenses.filter((l) => {
      if (!inDateRange(l.validTo, licFromDate, licToDate)) return false;
      if (q && !`${l.licenseNumber} ${l.user?.fullName ?? ''} ${l.status}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [licenses, licSearch, licFromDate, licToDate]);

  const filteredConflicts = useMemo(() => {
    const q = confSearch.trim().toLowerCase();
    if (!q) return conflicts;
    return conflicts.filter((cf) =>
      `${cf.entityName} ${cf.conflictCategory} ${cf.legalReason}`.toLowerCase().includes(q),
    );
  }, [conflicts, confSearch]);

  const certPagination = usePaginatedList(filteredCerts, 10);
  const licPagination = usePaginatedList(filteredLicenses, 10);
  const confPagination = usePaginatedList(filteredConflicts, 10);

  function openRevokeModal(cert: CertListItem) {
    setRevokeTarget(cert);
    setRevokeConfig({
      title: `Xác nhận Thu hồi Chứng thư ${cert.certificateNumber}?`,
      description: `Chứng thư số ${cert.certificateNumber} (Mã QR: ${cert.verificationCode}) sẽ chuyển sang trạng thái ĐÃ THU HỒI (REVOKED) trên cổng tra cứu công khai và lưu dấu vĩnh viễn vào Nhật ký Hồ sơ.`,
      confirmLabel: 'Xác nhận Thu hồi Chứng thư',
      tone: 'reject',
      reasonLabel: 'Nguyên do thu hồi Chứng thư (bắt buộc ≥ 15 ký tự)',
      reasonPlaceholder: 'Nhập rõ cơ sở pháp lý hoặc sai sót cần thu hồi và phát hành lại Chứng thư...',
      requireReason: true,
      minReasonLength: 15,
    });
  }

  async function handleConfirmRevoke(reason: string) {
    if (!revokeTarget) return;
    setBanner(null);
    setBusyAction(true);
    try {
      await vnsgApiRequest(`/certificates/${revokeTarget.id}/revoke`, {
        method: 'POST',
        body: { revocationReason: reason },
      });
      setBanner({
        type: 'success',
        text: `Đã thu hồi Chứng thư ${revokeTarget.certificateNumber} và ghi nhận vào chuỗi kiểm toán SHA-256.`,
      });
      setRevokeTarget(null);
      setRevokeConfig(null);
      await loadAll(true);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể thu hồi Chứng thư.',
      });
    } finally {
      setBusyAction(false);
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
      await loadAll(true);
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
      await loadAll(true);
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
      title="Chứng thư WORM 10 Năm & Pháp chế NĐ 78"
      subtitle="Quản trị Chứng thư QR Ed25519 • Thẻ Thẩm định viên Bộ Tài chính • Danh sách Xung đột lợi ích • Bảo mật MFA"
      headerAction={
        <IconRefreshButton
          loading={refreshing}
          title="Làm mới danh sách Chứng thư & Pháp chế"
          onClick={() => void loadAll(true)}
        />
      }
    >
      <div className="space-y-5">
        <SystemProgressBar
          visible={refreshing}
          label="Đang đồng bộ danh mục Chứng thư WORM, Thẻ TĐV và Xung đột lợi ích..."
        />

        <div className="vnsg-glass-card flex flex-wrap gap-2 rounded-2xl p-2">
          {[
            { id: 'certs', label: `Chứng thư WORM (${certs.length})`, icon: Award },
            { id: 'licenses', label: `Thẻ TĐV NĐ 78 (${licenses.length})`, icon: ShieldCheck },
            { id: 'conflicts', label: `Xung đột Lợi ích (${conflicts.length})`, icon: ShieldAlert },
            { id: 'mfa', label: 'Bảo mật MFA & Phân quyền', icon: KeyRound },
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
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  placeholder="Tìm số chứng thư, mã QR, tên tài sản..."
                  className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                />
              </div>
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
              <GlassDatePicker
                value={certFromDate}
                onChange={setCertFromDate}
                placeholder="Từ ngày"
                ariaLabel="Lọc chứng thư từ ngày"
              />
              <GlassDatePicker
                value={certToDate}
                onChange={setCertToDate}
                placeholder="Đến ngày"
                ariaLabel="Lọc chứng thư đến ngày"
              />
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
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-sm font-black text-[#2f6fed]">
                        {c.certificateNumber}
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          c.status === 'ISSUED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : c.status === 'REVOKED'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <p className="mt-0.5 font-bold text-slate-900">
                      {c.valuationCase?.assetName ?? c.verificationCode}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      Mã QR: <strong>{c.verificationCode}</strong> • Thẻ TĐV:{' '}
                      {c.appraiserLicense?.licenseNumber} • Hiệu lực đến: {c.validUntil.slice(0, 10)} •
                      WORM đến: {c.wormRetentionUntil.slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isOrgOwner && c.status === 'ISSUED' && (
                      <button
                        type="button"
                        onClick={() => openRevokeModal(c)}
                        className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Thu hồi
                      </button>
                    )}
                    <Link
                      href={`/verify/${encodeURIComponent(c.verificationCode)}?sig=${encodeURIComponent(c.qrEd25519Signature)}`}
                      className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                    >
                      <QrCode className="h-4 w-4" />
                      Xác thực QR
                    </Link>
                  </div>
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
            {hasRole('LICENSED_APPRAISER', 'DEPUTY_DIRECTOR', 'DIRECTOR') && (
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
                  <input
                    required
                    value={licNumber}
                    onChange={(e) => setLicNumber(e.target.value)}
                    placeholder="VD: XIII18.1234"
                    className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-bold text-slate-700">Năm ĐK Bộ TC</label>
                    <input
                      type="number"
                      value={licYear}
                      onChange={(e) => setLicYear(e.target.value)}
                      className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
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
                <h2 className="text-sm font-extrabold text-slate-900">
                  Danh sách Thẻ TĐV của Doanh nghiệp
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  value={licSearch}
                  onChange={(e) => setLicSearch(e.target.value)}
                  placeholder="Tìm số thẻ, tên TĐV..."
                  className="vnsg-glass-input rounded-xl px-3 py-2 text-xs"
                />
                <GlassDatePicker
                  value={licFromDate}
                  onChange={setLicFromDate}
                  placeholder="Hạn từ ngày"
                  ariaLabel="Lọc hạn thẻ từ ngày"
                />
                <GlassDatePicker
                  value={licToDate}
                  onChange={setLicToDate}
                  placeholder="Hạn đến ngày"
                  ariaLabel="Lọc hạn thẻ đến ngày"
                />
              </div>
              {licPagination.pageItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Chưa có thẻ TĐV nào phù hợp.</p>
              ) : (
                licPagination.pageItems.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-2xl bg-white/80 p-3.5 text-xs">
                    <div>
                      <p className="font-mono font-extrabold text-[#2f6fed]">{l.licenseNumber}</p>
                      <p className="text-slate-700">
                        {l.user?.fullName} • Năm ĐK: {l.mofRegistrationYear}
                      </p>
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
                <input
                  required
                  value={confName}
                  onChange={(e) => setConfName(e.target.value)}
                  placeholder="Tên cá nhân / tổ chức liên quan *"
                  className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                />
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
                  <input
                    required
                    minLength={6}
                    value={confIdValue}
                    onChange={(e) => setConfIdValue(e.target.value)}
                    placeholder="Số MST / CCCD *"
                    className="vnsg-glass-input col-span-2 rounded-xl px-3 py-2 font-mono text-xs"
                  />
                </div>
                <input
                  required
                  value={confCategory}
                  onChange={(e) => setConfCategory(e.target.value)}
                  placeholder="Nhóm quan hệ (VD: SHAREHOLDER_RELATED)"
                  className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                />
                <textarea
                  required
                  minLength={10}
                  rows={2}
                  value={confReason}
                  onChange={(e) => setConfReason(e.target.value)}
                  placeholder="Lý do pháp lý chặn xung đột lợi ích (≥ 10 ký tự) *"
                  className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                />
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
                <p className="py-6 text-center text-xs text-slate-500">
                  Chưa có đối tượng nào trong danh sách chặn.
                </p>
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

        {/* TAB 4: MFA TOTP & PERMISSIONS (ORG SCOPED — ZERO ADMIN/ROOT TEXT) */}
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
                <form
                  onSubmit={(e) => void handleEnableMfa(e)}
                  className="space-y-3 rounded-2xl bg-white/80 p-4 text-xs"
                >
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
                Ma trận Phân quyền Nghiệp vụ của tài khoản hiện tại
              </h2>
              <p className="mt-1 text-xs font-bold text-[#8c672b]">
                {user?.permissions?.roleLabelVi} ({user?.role})
              </p>
              <ul className="mt-4 space-y-2 text-xs">
                {[
                  { label: 'Khởi tạo Hồ sơ & Quét XĐLI Stage 1', ok: user?.permissions?.canCreateCase },
                  { label: 'Duyệt / Từ chối Checklist Stage 2', ok: user?.permissions?.canVerifyChecklist },
                  { label: 'Miễn trừ tài liệu có điều kiện (Ban Giám đốc)', ok: user?.permissions?.canWaiveChecklist },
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

      <ActionConfirmModal
        open={Boolean(revokeTarget && revokeConfig)}
        config={revokeConfig}
        busy={busyAction}
        onCancel={() => {
          setRevokeTarget(null);
          setRevokeConfig(null);
        }}
        onConfirm={handleConfirmRevoke}
      />
    </AppShell>
  );
}
