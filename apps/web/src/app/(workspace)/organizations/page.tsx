'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Users,
  FolderKanban,
  Search,
  Lock,
  Unlock,
  Trash2,
  ShieldAlert,
  Crown,
  ShieldCheck,
  RefreshCw,
  Award,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useRbac } from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface OrgSummaryRow {
  id: string;
  code: string;
  legalName: string;
  taxCode: string;
  mofCertificateNo: string | null;
  planTier: string;
  isActive: boolean;
  usersCount: number;
  casesCount: number;
  certificatesCount: number;
  createdAt: string;
}

interface OrgOverviewDto {
  organization: {
    id: string;
    code: string;
    legalName: string;
    taxCode: string;
    mofCertificateNo: string | null;
    planTier: string;
    isActive: boolean;
    createdAt: string;
  };
  users: Array<{
    id: string;
    email: string;
    fullName: string;
    role: string;
    isActive: boolean;
    mfaEnabled: boolean;
    lastLoginAt: string | null;
    createdAt: string;
  }>;
  cases: Array<{
    id: string;
    caseCode: string;
    assetClass: string;
    assetName: string;
    clientName: string;
    currentStage: string;
    slaDeadlineAt: string;
    finalConcludedValueVnd: string | null;
    createdAt: string;
  }>;
  certificates: Array<{
    id: string;
    certificateNumber: string;
    verificationCode: string;
    status: string;
    issuedAt: string;
  }>;
}

export default function OrganizationsGovernancePage() {
  const { user, isRootAdmin, canManageAllOrganizations, canDeleteOrganizations } = useRbac();
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [orgs, setOrgs] = useState<OrgSummaryRow[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [overview, setOverview] = useState<OrgOverviewDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<'users' | 'cases'>('users');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteOrg, setConfirmDeleteOrg] = useState<OrgSummaryRow | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [orgSearch, setOrgSearch] = useState('');
  const [orgStatusFilter, setOrgStatusFilter] = useState('ALL');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState('ALL');
  const [caseSearch, setCaseSearch] = useState('');
  const [caseStageFilter, setCaseStageFilter] = useState('ALL');

  const loadOrganizations = useCallback(async () => {
    if (!canManageAllOrganizations) return;
    setLoadingOrgs(true);
    try {
      const list = await vnsgApiRequest<OrgSummaryRow[]>('/admin/organizations');
      setOrgs(list);
      setSelectedOrgId((prev) => {
        if (prev && list.some((o) => o.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể tải danh sách tổ chức.',
      });
    } finally {
      setLoadingOrgs(false);
    }
  }, [canManageAllOrganizations]);

  const loadOverview = useCallback(async (tenantId: string) => {
    setLoadingDetail(true);
    try {
      const res = await vnsgApiRequest<OrgOverviewDto>(`/admin/organizations/${tenantId}/overview`);
      setOverview(res);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể tải chi tiết tổ chức.',
      });
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (!user || !canManageAllOrganizations) return;
    void loadOrganizations();
  }, [user, canManageAllOrganizations, loadOrganizations]);

  useEffect(() => {
    if (!selectedOrgId || !canManageAllOrganizations) {
      setOverview(null);
      return;
    }
    void loadOverview(selectedOrgId);
  }, [selectedOrgId, canManageAllOrganizations, loadOverview]);

  async function handleToggleOrgStatus(org: OrgSummaryRow, nextActive: boolean) {
    setBanner(null);
    setBusyKey(`ORG:${org.id}`);
    try {
      await vnsgApiRequest(`/admin/organizations/${org.id}/status`, {
        method: 'PATCH',
        body: { isActive: nextActive },
      });
      setBanner({
        type: 'success',
        text: nextActive
          ? `Root Admin đã kích hoạt lại tổ chức ${org.code} (${org.legalName}).`
          : `Đã vô hiệu hóa tổ chức ${org.code} (${org.legalName}) và thu hồi toàn bộ phiên đăng nhập.`,
      });
      await loadOrganizations();
      if (selectedOrgId === org.id) {
        await loadOverview(org.id);
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể cập nhật trạng thái tổ chức.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleCrossOrgUser(tenantId: string, targetUserId: string, nextActive: boolean) {
    setBanner(null);
    setBusyKey(`USER:${targetUserId}`);
    try {
      await vnsgApiRequest(`/admin/organizations/${tenantId}/users/${targetUserId}/status`, {
        method: 'PATCH',
        body: { isActive: nextActive },
      });
      setBanner({
        type: 'success',
        text: nextActive
          ? 'Root Admin đã kích hoạt lại tài khoản thành viên.'
          : 'Đã vô hiệu hóa thành viên thuộc tổ chức và thu hồi phiên đăng nhập.',
      });
      await loadOverview(tenantId);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể đổi trạng thái thành viên.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteOrg(org: OrgSummaryRow) {
    setBanner(null);
    setBusyKey(`DEL:${org.id}`);
    try {
      const res = await vnsgApiRequest<{ deleted: boolean; wormArchived: boolean; tenantCode: string }>(
        `/admin/organizations/${org.id}`,
        { method: 'DELETE' },
      );
      setConfirmDeleteOrg(null);
      setBanner({
        type: 'success',
        text: res.deleted
          ? `Root Admin đã xóa vĩnh viễn tổ chức ${org.code} (${org.legalName}).`
          : `Tổ chức ${org.code} có hồ sơ lưu trữ bất biến WORM 10 năm nên đã được đóng băng & thu hồi toàn bộ truy cập an toàn.`,
      });
      await loadOrganizations();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể xóa tổ chức.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  const filteredOrgs = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    return orgs.filter((o) => {
      if (orgStatusFilter === 'ACTIVE' && !o.isActive) return false;
      if (orgStatusFilter === 'DISABLED' && o.isActive) return false;
      if (q && !`${o.code} ${o.legalName} ${o.taxCode}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [orgs, orgSearch, orgStatusFilter]);

  const filteredMembers = useMemo(() => {
    const list = overview?.users ?? [];
    const q = memberSearch.trim().toLowerCase();
    return list.filter((u) => {
      if (memberRoleFilter !== 'ALL' && u.role !== memberRoleFilter) return false;
      if (q && !`${u.fullName} ${u.email} ${u.role}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [overview, memberSearch, memberRoleFilter]);

  const filteredCases = useMemo(() => {
    const list = overview?.cases ?? [];
    const q = caseSearch.trim().toLowerCase();
    return list.filter((c) => {
      if (caseStageFilter !== 'ALL' && c.currentStage !== caseStageFilter) return false;
      if (q && !`${c.caseCode} ${c.assetName} ${c.clientName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [overview, caseSearch, caseStageFilter]);

  const orgPagination = usePaginatedList(filteredOrgs, 10);
  const memberPagination = usePaginatedList(filteredMembers, 10);
  const casePagination = usePaginatedList(filteredCases, 10);

  const totals = useMemo(() => {
    return orgs.reduce(
      (acc, o) => ({
        active: acc.active + (o.isActive ? 1 : 0),
        users: acc.users + o.usersCount,
        cases: acc.cases + o.casesCount,
        certs: acc.certs + o.certificatesCount,
      }),
      { active: 0, users: 0, cases: 0, certs: 0 },
    );
  }, [orgs]);

  const availableMemberRoles = useMemo(
    () => Array.from(new Set((overview?.users ?? []).map((u) => u.role))).sort(),
    [overview],
  );
  const availableCaseStages = useMemo(
    () => Array.from(new Set((overview?.cases ?? []).map((c) => c.currentStage))).sort(),
    [overview],
  );

  return (
    <AppShell
      requireAuth
      title="Quản trị & Giám sát Toàn bộ Tổ chức"
      subtitle={
        isRootAdmin
          ? 'Đặc quyền Root Admin: Xem toàn bộ tổ chức, thành viên, hồ sơ • Vô hiệu hóa / Kích hoạt • Xóa tổ chức'
          : 'Phạm vi Super Admin: Giám sát tất cả tổ chức, nhân viên, hồ sơ từng tổ chức & Vô hiệu hóa (không có quyền xóa)'
      }
    >
      {!canManageAllOrganizations ? (
        <div className="vnsg-glass-card mx-auto max-w-xl rounded-[28px] p-10 text-center">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-rose-600" />
          <h2 className="text-lg font-black text-slate-900">
            Khu vực dành riêng cho SUPER_ADMIN &amp; ROOT_ADMIN
          </h2>
          <p className="mt-2 text-xs text-slate-600">
            Để đảm bảo cô lập dữ liệu nghiêm ngặt giữa các tổ chức, mỗi doanh nghiệp chỉ được truy
            cập thành viên và hồ sơ thuộc tổ chức của mình.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Authority Notice & Global KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="vnsg-glass-card rounded-[22px] p-4">
              <p className="text-xs font-semibold text-slate-500">Tổng số Tổ chức</p>
              <p className="mt-1 font-mono text-2xl font-black text-slate-900">{orgs.length}</p>
              <p className="mt-1 text-[11px] font-bold text-emerald-700">
                Hoạt động: {totals.active} • Vô hiệu hóa: {orgs.length - totals.active}
              </p>
            </div>
            <div className="vnsg-glass-card rounded-[22px] p-4">
              <p className="text-xs font-semibold text-slate-500">Tổng Nhân sự toàn hệ thống</p>
              <p className="mt-1 font-mono text-2xl font-black text-[#2f6fed]">{totals.users}</p>
              <p className="mt-1 text-[11px] text-slate-500">Cô lập dữ liệu theo Mã tổ chức</p>
            </div>
            <div className="vnsg-glass-card rounded-[22px] p-4">
              <p className="text-xs font-semibold text-slate-500">Tổng Hồ sơ Thẩm định</p>
              <p className="mt-1 font-mono text-2xl font-black text-slate-900">{totals.cases}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                Chứng thư WORM: <strong className="text-[#8c672b]">{totals.certs}</strong>
              </p>
            </div>
            <div className="vnsg-glass-card flex flex-col justify-between rounded-[22px] border border-amber-200/80 bg-amber-50/70 p-4">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                {isRootAdmin ? (
                  <Crown className="h-4 w-4 text-[#c58e24]" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-[#2f6fed]" />
                )}
                <span>Quyền hiện tại: {user?.role}</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-amber-900">
                {isRootAdmin
                  ? 'Toàn quyền xem, vô hiệu hóa, kích hoạt lại và Xóa tổ chức.'
                  : 'Được xem hết tổ chức/nhân viên/hồ sơ và Vô hiệu hóa — KHÔNG có quyền Xóa.'}
              </p>
            </div>
          </div>

          {banner && (
            <div
              className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-bold ${
                banner.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {banner.type === 'error' ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
          )}

          {/* Delete Confirmation Bar (ROOT_ADMIN ONLY) */}
          {confirmDeleteOrg && canDeleteOrganizations && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-rose-300 bg-rose-50 px-5 py-4 text-xs text-rose-950 shadow-sm">
              <div>
                <p className="font-black text-rose-800">
                  XÁC NHẬN XÓA TỔ CHỨC: {confirmDeleteOrg.code} — {confirmDeleteOrg.legalName}
                </p>
                <p className="mt-0.5 text-rose-700">
                  Thao tác này sẽ xóa toàn bộ nhân sự &amp; hồ sơ của tổ chức (nếu có Chứng thư
                  WORM 10 năm sẽ tự động chuyển sang đóng băng an toàn). Bạn có chắc chắn tiếp tục?
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOrg(null)}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={busyKey === `DEL:${confirmDeleteOrg.id}`}
                  onClick={() => void handleDeleteOrg(confirmDeleteOrg)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {busyKey === `DEL:${confirmDeleteOrg.id}` ? 'Đang xóa...' : 'Xác nhận Xóa ngay'}
                </button>
              </div>
            </div>
          )}

          {/* Main 2-Column Split: Left = Organizations List | Right = Selected Organization Details */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* LEFT: ALL ORGANIZATIONS */}
            <section className="vnsg-glass-card space-y-3 rounded-[24px] p-5 xl:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Building2 className="h-4 w-4 text-[#c58e24]" />
                  Danh sách Tổ chức ({filteredOrgs.length})
                </h2>
                <button
                  type="button"
                  onClick={() => void loadOrganizations()}
                  className="vnsg-glass-pill inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:text-[#2f6fed]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Làm mới
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <div className="relative min-w-[160px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={orgSearch}
                    onChange={(e) => setOrgSearch(e.target.value)}
                    placeholder="Tìm Mã tổ chức, tên công ty, MST..."
                    className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                  />
                </div>
                <div className="w-36">
                  <SearchableSelect
                    value={orgStatusFilter}
                    onChange={setOrgStatusFilter}
                    searchPlaceholder="Trạng thái..."
                    options={[
                      { value: 'ALL', label: 'Mọi trạng thái' },
                      { value: 'ACTIVE', label: 'Hoạt động' },
                      { value: 'DISABLED', label: 'Vô hiệu hóa' },
                    ]}
                  />
                </div>
              </div>

              {loadingOrgs ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/75" />
                  ))}
                </div>
              ) : orgPagination.pageItems.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Không tìm thấy tổ chức nào phù hợp.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {orgPagination.pageItems.map((org) => {
                    const selected = selectedOrgId === org.id;
                    const isOwnOrg = org.id === user?.tenantId;
                    const isSystemDefault = org.code === 'VNSG-DEFAULT';
                    const isBusy = busyKey === `ORG:${org.id}` || busyKey === `DEL:${org.id}`;

                    return (
                      <div
                        key={org.id}
                        className={`rounded-2xl border p-3.5 text-xs transition ${
                          selected
                            ? 'border-[#2f6fed] bg-blue-50/75 shadow-sm'
                            : org.isActive
                              ? 'border-white/90 bg-white/80 hover:bg-white'
                              : 'border-rose-200 bg-rose-50/65'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            pulseStepTransition();
                            setSelectedOrgId(org.id);
                          }}
                          className="w-full text-left"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs font-black text-[#2f6fed]">
                              {org.code}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                org.isActive
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {org.isActive ? 'Hoạt động' : 'Vô hiệu hóa'}
                            </span>
                          </div>
                          <p className="mt-1 font-extrabold text-slate-900">{org.legalName}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                            MST: {org.taxCode} • {org.usersCount} nhân sự • {org.casesCount} hồ sơ •{' '}
                            {org.certificatesCount} chứng thư
                          </p>
                        </button>

                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200/60 pt-2.5">
                          {isRootAdmin ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy || (isOwnOrg && org.isActive)}
                                onClick={() => void handleToggleOrgStatus(org, !org.isActive)}
                                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-40 ${
                                  org.isActive
                                    ? 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                }`}
                              >
                                {org.isActive ? (
                                  <Lock className="h-3 w-3" />
                                ) : (
                                  <Unlock className="h-3 w-3" />
                                )}
                                {org.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || isOwnOrg}
                                onClick={() => setConfirmDeleteOrg(org)}
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                              >
                                <Trash2 className="h-3 w-3" />
                                Xóa tổ chức
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy || !org.isActive || isOwnOrg || isSystemDefault}
                              onClick={() => void handleToggleOrgStatus(org, false)}
                              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Lock className="h-3 w-3" />
                              {org.isActive ? 'Vô hiệu hóa tổ chức' : 'Đã vô hiệu hóa'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <DataTablePagination
                totalItems={orgPagination.totalItems}
                page={orgPagination.page}
                pageSize={orgPagination.pageSize}
                onPageChange={orgPagination.setPage}
                onPageSizeChange={orgPagination.setPageSize}
              />
            </section>

            {/* RIGHT: SELECTED ORGANIZATION MEMBERS & VALUATION CASES */}
            <section className="vnsg-glass-card space-y-4 rounded-[24px] p-5 xl:col-span-7">
              {loadingDetail || !overview ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  {loadingDetail
                    ? 'Đang tải danh sách thành viên và hồ sơ của tổ chức...'
                    : 'Chọn một tổ chức bên trái để xem chi tiết nhân sự và hồ sơ thẩm định.'}
                </div>
              ) : (
                <>
                  {/* Selected Org Banner */}
                  <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-white/90 bg-white/80 p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-mono text-xs font-black text-[#2f6fed]">
                          {overview.organization.code}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#7a5010]">
                          MST: {overview.organization.taxCode}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            overview.organization.isActive
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {overview.organization.isActive ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-base font-black text-slate-900">
                        {overview.organization.legalName}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {overview.users.length} thành viên • {overview.cases.length} hồ sơ thẩm định
                        • {overview.certificates.length} chứng thư WORM
                      </p>
                    </div>
                  </div>

                  {/* Detail Tabs */}
                  <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/75 p-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailTab('users')}
                      className={`inline-flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition ${
                        detailTab === 'users'
                          ? 'vnsg-cobalt-btn'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      <Users className="h-4 w-4" />
                      Nhân sự Tổ chức ({overview.users.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('cases')}
                      className={`inline-flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition ${
                        detailTab === 'cases'
                          ? 'vnsg-cobalt-btn'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      <FolderKanban className="h-4 w-4" />
                      Hồ sơ Thẩm định ({overview.cases.length})
                    </button>
                  </div>

                  {/* TAB A: ORG MEMBERS */}
                  {detailTab === 'users' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <div className="relative min-w-[180px] flex-1">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            placeholder="Tìm họ tên, Gmail thành viên..."
                            className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                          />
                        </div>
                        <div className="w-48">
                          <SearchableSelect
                            value={memberRoleFilter}
                            onChange={setMemberRoleFilter}
                            searchPlaceholder="Tìm vai trò..."
                            options={[
                              { value: 'ALL', label: 'Tất cả vai trò' },
                              ...availableMemberRoles.map((r) => ({ value: r, label: r })),
                            ]}
                          />
                        </div>
                      </div>

                      {memberPagination.pageItems.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-500">
                          Không có thành viên nào phù hợp.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {memberPagination.pageItems.map((m) => {
                            const isSelf = m.id === user?.id;
                            const isTargetRoot = m.role === 'ROOT_ADMIN';
                            const isBusy = busyKey === `USER:${m.id}`;

                            return (
                              <div
                                key={m.id}
                                className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3 text-xs ${
                                  m.isActive
                                    ? 'border-white/90 bg-white/80'
                                    : 'border-rose-200 bg-rose-50/70'
                                }`}
                              >
                                <div className="min-w-[180px] flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-bold text-slate-900">{m.fullName}</span>
                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                      {m.role}
                                    </span>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                        m.isActive
                                          ? 'bg-emerald-100 text-emerald-700'
                                          : 'bg-rose-100 text-rose-700'
                                      }`}
                                    >
                                      {m.isActive ? 'Hoạt động' : 'Vô hiệu hóa'}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                    {m.email}
                                  </p>
                                </div>

                                {isRootAdmin ? (
                                  <button
                                    type="button"
                                    disabled={isSelf || isBusy}
                                    onClick={() =>
                                      void handleToggleCrossOrgUser(
                                        overview.organization.id,
                                        m.id,
                                        !m.isActive,
                                      )
                                    }
                                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-40 ${
                                      m.isActive
                                        ? 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                    }`}
                                  >
                                    {m.isActive ? (
                                      <Lock className="h-3 w-3" />
                                    ) : (
                                      <Unlock className="h-3 w-3" />
                                    )}
                                    {m.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isSelf || isTargetRoot || !m.isActive || isBusy}
                                    onClick={() =>
                                      void handleToggleCrossOrgUser(
                                        overview.organization.id,
                                        m.id,
                                        false,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <Lock className="h-3 w-3" />
                                    {m.isActive ? 'Vô hiệu hóa' : 'Đã vô hiệu hóa'}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <DataTablePagination
                        totalItems={memberPagination.totalItems}
                        page={memberPagination.page}
                        pageSize={memberPagination.pageSize}
                        onPageChange={memberPagination.setPage}
                        onPageSizeChange={memberPagination.setPageSize}
                      />
                    </div>
                  )}

                  {/* TAB B: ORG VALUATION CASES */}
                  {detailTab === 'cases' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <div className="relative min-w-[180px] flex-1">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            value={caseSearch}
                            onChange={(e) => setCaseSearch(e.target.value)}
                            placeholder="Tìm mã hồ sơ, tài sản, khách hàng..."
                            className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                          />
                        </div>
                        <div className="w-52">
                          <SearchableSelect
                            value={caseStageFilter}
                            onChange={setCaseStageFilter}
                            searchPlaceholder="Tìm giai đoạn..."
                            options={[
                              { value: 'ALL', label: 'Tất cả giai đoạn' },
                              ...availableCaseStages.map((s) => ({ value: s, label: s })),
                            ]}
                          />
                        </div>
                      </div>

                      {casePagination.pageItems.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-500">
                          Tổ chức này chưa có hồ sơ thẩm định nào trong bộ lọc.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {casePagination.pageItems.map((c) => (
                            <div
                              key={c.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/90 bg-white/80 p-3 text-xs"
                            >
                              <div className="min-w-[200px] flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono font-black text-[#2f6fed]">
                                    {c.caseCode}
                                  </span>
                                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                    {c.assetClass}
                                  </span>
                                  <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#2f6fed]">
                                    {c.currentStage}
                                  </span>
                                </div>
                                <p className="mt-1 font-bold text-slate-900">{c.assetName}</p>
                                <p className="text-[11px] text-slate-500">
                                  Khách hàng: {c.clientName} • SLA: {c.slaDeadlineAt.slice(0, 10)}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="font-mono font-extrabold text-slate-900">
                                  {c.finalConcludedValueVnd
                                    ? `${(Number(c.finalConcludedValueVnd) / 1_000_000_000).toFixed(2)} tỷ VNĐ`
                                    : 'Đang thẩm định'}
                                </p>
                                <p className="inline-flex items-center gap-1 text-[10px] text-[#8c672b]">
                                  <Award className="h-3 w-3" />
                                  Tạo ngày {c.createdAt.slice(0, 10)}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <DataTablePagination
                        totalItems={casePagination.totalItems}
                        page={casePagination.page}
                        pageSize={casePagination.pageSize}
                        onPageChange={casePagination.setPage}
                        onPageSizeChange={casePagination.setPageSize}
                      />
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
