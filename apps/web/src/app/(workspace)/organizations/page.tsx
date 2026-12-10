'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Building2,
  Users,
  FolderKanban,
  ScrollText,
  Search,
  Lock,
  Unlock,
  Trash2,
  ShieldAlert,
  Crown,
  ShieldCheck,
  Award,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import {
  ActionConfirmModal,
  type ActionConfirmConfig,
} from '@/components/ui/action-confirm-modal';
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

interface OrgCaseLogRow {
  id: string;
  sequenceNo: number;
  entityType: string;
  entityId: string;
  action: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  payloadJson: Record<string, unknown>;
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
    valuationDate?: string;
    stageIndex?: number;
    stageProgressPct?: number;
    slaState?: 'ON_TRACK' | 'WARNING' | 'BREACHED';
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
  caseLogs?: OrgCaseLogRow[];
}

const STAGE_SHORT_MAP: Record<string, string> = {
  STAGE_1_INTAKE_CONTRACT: 'S1 Tiếp nhận',
  STAGE_2_CHECKLIST_OCR: 'S2 Checklist & OCR',
  STAGE_3_FIELD_SURVEY: 'S3 Khảo sát',
  STAGE_4_MARKET_COMPDB: 'S4 TSSS & GIS',
  STAGE_5_CALCULATION_AUTODOC: 'S5 Tính giá',
  STAGE_6_QA_SIGNING: 'S6 QA & Ký số',
  STAGE_7_ARCHIVE_FLYWHEEL: 'S7 Hoàn tất WORM',
};

function matchesDateRange(isoDate: string | undefined, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  if (!isoDate) return false;
  const day = isoDate.slice(0, 10);
  if (fromDate && day < fromDate) return false;
  if (toDate && day > toDate) return false;
  return true;
}

function extractReasonFromPayload(payload: Record<string, unknown>): string | null {
  for (const key of ['reason', 'comments', 'notes', 'verificationNote', 'rejectionReason', 'waiverReason', 'revocationReason']) {
    const val = payload[key];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return null;
}

type PendingOrgAction =
  | { kind: 'ORG_STATUS'; org: OrgSummaryRow; nextActive: boolean }
  | { kind: 'ORG_DELETE'; org: OrgSummaryRow }
  | { kind: 'USER_STATUS'; tenantId: string; userId: string; fullName: string; nextActive: boolean };

function OrganizationsGovernanceInner() {
  const searchParams = useSearchParams();
  const requestedOrgId = searchParams?.get('org') ?? null;

  const { user, isRootAdmin, canManageAllOrganizations, canDeleteOrganizations } = useRbac();
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [orgs, setOrgs] = useState<OrgSummaryRow[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(requestedOrgId);
  const [overview, setOverview] = useState<OrgOverviewDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<'users' | 'cases' | 'logs'>('users');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Confirm Modal State (Req 2e)
  const [pendingAction, setPendingAction] = useState<PendingOrgAction | null>(null);
  const [confirmConfig, setConfirmConfig] = useState<ActionConfirmConfig | null>(null);

  // Filters: Left Orgs List
  const [orgSearch, setOrgSearch] = useState('');
  const [orgStatusFilter, setOrgStatusFilter] = useState('ALL');
  const [orgFromDate, setOrgFromDate] = useState('');
  const [orgToDate, setOrgToDate] = useState('');

  // Filters: Members Tab
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState('ALL');
  const [memberFromDate, setMemberFromDate] = useState('');
  const [memberToDate, setMemberToDate] = useState('');

  // Filters: Cases Tab
  const [caseSearch, setCaseSearch] = useState('');
  const [caseStageFilter, setCaseStageFilter] = useState('ALL');
  const [caseFromDate, setCaseFromDate] = useState('');
  const [caseToDate, setCaseToDate] = useState('');

  // Filters: Org Case Logs Tab
  const [logSearch, setLogSearch] = useState('');
  const [logFromDate, setLogFromDate] = useState('');
  const [logToDate, setLogToDate] = useState('');

  const loadOrganizations = useCallback(
    async (showBar = false) => {
      if (!canManageAllOrganizations) return;
      if (showBar) setRefreshing(true);
      setLoadingOrgs(true);
      try {
        const list = await vnsgApiRequest<OrgSummaryRow[]>('/admin/organizations', {
          suppressGlobalProgress: true,
        });
        setOrgs(list);
        setSelectedOrgId((prev) => {
          if (requestedOrgId && list.some((o) => o.id === requestedOrgId)) return requestedOrgId;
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
        setRefreshing(false);
      }
    },
    [canManageAllOrganizations, requestedOrgId],
  );

  const loadOverview = useCallback(async (tenantId: string) => {
    setLoadingDetail(true);
    try {
      const res = await vnsgApiRequest<OrgOverviewDto>(`/admin/organizations/${tenantId}/overview`, {
        suppressGlobalProgress: true,
      });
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

  function openOrgStatusConfirm(org: OrgSummaryRow, nextActive: boolean) {
    setPendingAction({ kind: 'ORG_STATUS', org, nextActive });
    setConfirmConfig({
      title: nextActive
        ? `Kích hoạt lại tổ chức ${org.code}?`
        : `Vô hiệu hóa tổ chức ${org.code}?`,
      description: nextActive
        ? `Khôi phục quyền đăng nhập và làm việc cho doanh nghiệp "${org.legalName}" (MST: ${org.taxCode}).`
        : `Tạm ngưng quyền truy cập và thu hồi toàn bộ phiên đăng nhập của "${org.legalName}" (MST: ${org.taxCode}).`,
      confirmLabel: nextActive ? 'Xác nhận Kích hoạt' : 'Xác nhận Vô hiệu hóa',
      tone: nextActive ? 'approve' : 'reject',
      reasonLabel: 'Nguyên do / Ghi chú quản trị (lưu nhật ký đối soát)',
      reasonPlaceholder: nextActive
        ? 'VD: Tổ chức đã hoàn tất thanh toán phí sử dụng dịch vụ...'
        : 'VD: Tạm ngưng do quá hạn thanh toán phí hoặc yêu cầu kiểm tra tuân thủ...',
      requireReason: !nextActive,
      minReasonLength: 5,
    });
  }

  function openOrgDeleteConfirm(org: OrgSummaryRow) {
    setPendingAction({ kind: 'ORG_DELETE', org });
    setConfirmConfig({
      title: `Xóa tổ chức ${org.code}?`,
      description: `Thao tác sẽ xóa nhân sự & hồ sơ của "${org.legalName}". Nếu tổ chức đã có Chứng thư WORM 10 năm sẽ tự động chuyển sang đóng băng an toàn.`,
      confirmLabel: 'Xác nhận Xóa ngay',
      tone: 'reject',
      reasonLabel: 'Nguyên do xóa tổ chức',
      reasonPlaceholder: 'Nhập rõ lý do xóa tổ chức khỏi nền tảng...',
      requireReason: true,
      minReasonLength: 8,
    });
  }

  function openUserStatusConfirm(
    tenantId: string,
    userId: string,
    fullName: string,
    nextActive: boolean,
  ) {
    setPendingAction({ kind: 'USER_STATUS', tenantId, userId, fullName, nextActive });
    setConfirmConfig({
      title: nextActive
        ? `Kích hoạt lại tài khoản ${fullName}?`
        : `Vô hiệu hóa tài khoản ${fullName}?`,
      description: nextActive
        ? `Cho phép tài khoản ${fullName} tiếp tục đăng nhập vào không gian tổ chức.`
        : `Tạm khóa tài khoản ${fullName} và thu hồi ngay các phiên đang hoạt động.`,
      confirmLabel: nextActive ? 'Xác nhận Kích hoạt' : 'Xác nhận Vô hiệu hóa',
      tone: nextActive ? 'approve' : 'reject',
      reasonLabel: 'Nguyên do / Ghi chú (lưu nhật ký)',
      reasonPlaceholder: 'Nhập nguyên do cập nhật trạng thái nhân sự (nếu có)...',
      requireReason: !nextActive,
      minReasonLength: 5,
    });
  }

  async function executePendingAction(reason: string) {
    if (!pendingAction) return;
    setBanner(null);

    if (pendingAction.kind === 'ORG_STATUS') {
      const { org, nextActive } = pendingAction;
      setBusyKey(`ORG:${org.id}`);
      try {
        await vnsgApiRequest(`/admin/organizations/${org.id}/status`, {
          method: 'PATCH',
          body: { isActive: nextActive, ...(reason ? { reason } : {}) },
        });
        setBanner({
          type: 'success',
          text: nextActive
            ? `Đã kích hoạt lại tổ chức ${org.code} (${org.legalName}).`
            : `Đã vô hiệu hóa tổ chức ${org.code} (${org.legalName}) và thu hồi toàn bộ phiên đăng nhập.`,
        });
        setPendingAction(null);
        setConfirmConfig(null);
        await loadOrganizations(true);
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
      return;
    }

    if (pendingAction.kind === 'ORG_DELETE') {
      const { org } = pendingAction;
      setBusyKey(`DEL:${org.id}`);
      try {
        const res = await vnsgApiRequest<{ deleted: boolean; wormArchived: boolean; tenantCode: string }>(
          `/admin/organizations/${org.id}`,
          { method: 'DELETE' },
        );
        setBanner({
          type: 'success',
          text: res.deleted
            ? `Đã xóa tổ chức ${org.code} (${org.legalName}) khỏi hệ thống.`
            : `Tổ chức ${org.code} có hồ sơ lưu trữ bất biến WORM 10 năm nên đã được đóng băng & thu hồi truy cập an toàn.`,
        });
        setPendingAction(null);
        setConfirmConfig(null);
        await loadOrganizations(true);
      } catch (err) {
        setBanner({
          type: 'error',
          text: err instanceof VnsgApiError ? err.message : 'Không thể xóa tổ chức.',
        });
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (pendingAction.kind === 'USER_STATUS') {
      const { tenantId, userId, nextActive } = pendingAction;
      setBusyKey(`USER:${userId}`);
      try {
        await vnsgApiRequest(`/admin/organizations/${tenantId}/users/${userId}/status`, {
          method: 'PATCH',
          body: { isActive: nextActive, ...(reason ? { reason } : {}) },
        });
        setBanner({
          type: 'success',
          text: nextActive
            ? 'Đã kích hoạt lại tài khoản thành viên.'
            : 'Đã vô hiệu hóa thành viên thuộc tổ chức và thu hồi phiên đăng nhập.',
        });
        setPendingAction(null);
        setConfirmConfig(null);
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
  }

  const filteredOrgs = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    return orgs.filter((o) => {
      if (orgStatusFilter === 'ACTIVE' && !o.isActive) return false;
      if (orgStatusFilter === 'DISABLED' && o.isActive) return false;
      if (!matchesDateRange(o.createdAt, orgFromDate, orgToDate)) return false;
      if (q && !`${o.code} ${o.legalName} ${o.taxCode}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [orgs, orgSearch, orgStatusFilter, orgFromDate, orgToDate]);

  const filteredMembers = useMemo(() => {
    const list = overview?.users ?? [];
    const q = memberSearch.trim().toLowerCase();
    return list.filter((u) => {
      if (memberRoleFilter !== 'ALL' && u.role !== memberRoleFilter) return false;
      if (!matchesDateRange(u.createdAt, memberFromDate, memberToDate)) return false;
      if (q && !`${u.fullName} ${u.email} ${u.role}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [overview, memberSearch, memberRoleFilter, memberFromDate, memberToDate]);

  const filteredCases = useMemo(() => {
    const list = overview?.cases ?? [];
    const q = caseSearch.trim().toLowerCase();
    return list.filter((c) => {
      if (caseStageFilter !== 'ALL' && c.currentStage !== caseStageFilter) return false;
      if (!matchesDateRange(c.valuationDate ?? c.createdAt, caseFromDate, caseToDate)) return false;
      if (q && !`${c.caseCode} ${c.assetName} ${c.clientName} ${c.assetClass}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [overview, caseSearch, caseStageFilter, caseFromDate, caseToDate]);

  const filteredCaseLogs = useMemo(() => {
    const list = overview?.caseLogs ?? [];
    const q = logSearch.trim().toLowerCase();
    return list.filter((l) => {
      if (!matchesDateRange(l.createdAt, logFromDate, logToDate)) return false;
      if (
        q &&
        !`${l.action} ${l.entityType} ${l.actorName} ${l.actorEmail} ${JSON.stringify(l.payloadJson)}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [overview, logSearch, logFromDate, logToDate]);

  const orgPagination = usePaginatedList(filteredOrgs, 10);
  const memberPagination = usePaginatedList(filteredMembers, 10);
  const casePagination = usePaginatedList(filteredCases, 10);
  const logPagination = usePaginatedList(filteredCaseLogs, 10);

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
      title="Quản trị Tổ chức & Đối soát Hồ sơ"
      subtitle={
        isRootAdmin
          ? 'Quản trị toàn bộ tổ chức, nhân sự, số hồ sơ, tiến độ & nhật ký xử lý • Hỗ trợ thu phí & toàn quyền kiểm soát'
          : 'Quản trị tổng thể tổ chức, nhân sự, số lượng & tiến độ hồ sơ, nhật ký xử lý để hỗ trợ & đối soát thu phí'
      }
      headerAction={
        canManageAllOrganizations ? (
          <IconRefreshButton
            loading={refreshing || loadingOrgs}
            title="Làm mới danh sách tổ chức & dữ liệu đối soát"
            onClick={() => {
              void loadOrganizations(true);
              if (selectedOrgId) void loadOverview(selectedOrgId);
            }}
          />
        ) : undefined
      }
    >
      {!canManageAllOrganizations ? (
        <div className="vnsg-glass-card mx-auto max-w-xl rounded-[28px] p-10 text-center">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-rose-600" />
          <h2 className="text-lg font-black text-slate-900">
            Bạn không có quyền truy cập khu vực này
          </h2>
          <p className="mt-2 text-xs text-slate-600">
            Để đảm bảo cô lập dữ liệu nghiêm ngặt giữa các doanh nghiệp, mỗi tổ chức chỉ quản lý
            nhân sự và hồ sơ thuộc đơn vị của mình.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <SystemProgressBar
            visible={refreshing || loadingDetail}
            label="Đang đồng bộ danh sách Tổ chức, tiến độ hồ sơ và nhật ký xử lý..."
            sublabel="Hệ thống tải trực tiếp số liệu đối soát theo thời gian thực"
          />

          {/* Global KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="vnsg-glass-card rounded-[22px] p-4">
              <p className="text-xs font-semibold text-slate-500">Tổng số Tổ chức</p>
              <p className="mt-1 font-mono text-2xl font-black text-slate-900">{orgs.length}</p>
              <p className="mt-1 text-[11px] font-bold text-emerald-700">
                Hoạt động: {totals.active} • Tạm ngưng: {orgs.length - totals.active}
              </p>
            </div>
            <div className="vnsg-glass-card rounded-[22px] p-4">
              <p className="text-xs font-semibold text-slate-500">Tổng Nhân sự Doanh nghiệp</p>
              <p className="mt-1 font-mono text-2xl font-black text-[#2f6fed]">{totals.users}</p>
              <p className="mt-1 text-[11px] text-slate-500">Cô lập tuyệt đối theo từng tổ chức</p>
            </div>
            <div className="vnsg-glass-card rounded-[22px] p-4">
              <p className="text-xs font-semibold text-slate-500">Tổng Hồ sơ Thẩm định</p>
              <p className="mt-1 font-mono text-2xl font-black text-slate-900">{totals.cases}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                Chứng thư WORM đã xuất: <strong className="text-[#8c672b]">{totals.certs}</strong>
              </p>
            </div>
            <div className="vnsg-glass-card flex flex-col justify-between rounded-[22px] border border-amber-200/80 bg-amber-50/70 p-4">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                {isRootAdmin ? (
                  <Crown className="h-4 w-4 text-[#c58e24]" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-[#2f6fed]" />
                )}
                <span>{isRootAdmin ? 'Quản trị Tối cao' : 'Quản trị Hệ thống'}</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-amber-900">
                {isRootAdmin
                  ? 'Toàn quyền giám sát đối soát, kích hoạt/vô hiệu hóa và xóa tổ chức.'
                  : 'Giám sát tổ chức, nhân sự, tiến độ hồ sơ, nhật ký và tạm ngưng/vô hiệu hóa khi cần.'}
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

          {/* Main 2-Column Split */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* LEFT: ALL ORGANIZATIONS */}
            <section className="vnsg-glass-card space-y-3 rounded-[24px] p-5 xl:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Building2 className="h-4 w-4 text-[#c58e24]" />
                  Danh sách Tổ chức ({filteredOrgs.length})
                </h2>
                <IconRefreshButton
                  loading={refreshing || loadingOrgs}
                  title="Tải lại danh sách tổ chức"
                  onClick={() => void loadOrganizations(true)}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="relative sm:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={orgSearch}
                    onChange={(e) => setOrgSearch(e.target.value)}
                    placeholder="Tìm Mã tổ chức, tên công ty, MST..."
                    className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                  />
                </div>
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
                <div className="grid grid-cols-2 gap-1.5">
                  <GlassDatePicker
                    value={orgFromDate}
                    onChange={setOrgFromDate}
                    placeholder="Từ ngày"
                    ariaLabel="Lọc tổ chức từ ngày"
                  />
                  <GlassDatePicker
                    value={orgToDate}
                    onChange={setOrgToDate}
                    placeholder="Đến ngày"
                    ariaLabel="Lọc tổ chức đến ngày"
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
                  Không tìm thấy tổ chức nào phù hợp bộ lọc.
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
                                onClick={() => openOrgStatusConfirm(org, !org.isActive)}
                                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-40 ${
                                  org.isActive
                                    ? 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                }`}
                              >
                                {org.isActive ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                                {org.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
                              </button>
                              {canDeleteOrganizations && (
                                <button
                                  type="button"
                                  disabled={isBusy || isOwnOrg}
                                  onClick={() => openOrgDeleteConfirm(org)}
                                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Xóa tổ chức
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy || !org.isActive || isOwnOrg || isSystemDefault}
                              onClick={() => openOrgStatusConfirm(org, false)}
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

            {/* RIGHT: SELECTED ORGANIZATION MEMBERS, CASES PROGRESS & CASE LOGS */}
            <section className="vnsg-glass-card space-y-4 rounded-[24px] p-5 xl:col-span-7">
              {loadingDetail || !overview ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  {loadingDetail
                    ? 'Đang tải thông tin nhân sự, hồ sơ và nhật ký của tổ chức...'
                    : 'Chọn một tổ chức bên trái để xem chi tiết nhân sự, tiến độ hồ sơ và nhật ký đối soát.'}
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
                        {overview.users.length} nhân sự • {overview.cases.length} hồ sơ thẩm định •{' '}
                        {overview.certificates.length} chứng thư WORM •{' '}
                        {(overview.caseLogs ?? []).length} bản ghi nhật ký
                      </p>
                    </div>
                  </div>

                  {/* 3 Detail Tabs */}
                  <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white/75 p-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailTab('users')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition ${
                        detailTab === 'users'
                          ? 'vnsg-cobalt-btn'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" />
                      Nhân sự ({overview.users.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('cases')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition ${
                        detailTab === 'cases'
                          ? 'vnsg-cobalt-btn'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      <FolderKanban className="h-3.5 w-3.5" />
                      Hồ sơ &amp; Tiến độ ({overview.cases.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('logs')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition ${
                        detailTab === 'logs'
                          ? 'vnsg-cobalt-btn'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      <ScrollText className="h-3.5 w-3.5" />
                      Log Hồ sơ ({(overview.caseLogs ?? []).length})
                    </button>
                  </div>

                  {/* TAB A: ORG MEMBERS */}
                  {detailTab === 'users' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <div className="relative sm:col-span-2">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            placeholder="Tìm họ tên, Gmail thành viên..."
                            className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                          />
                        </div>
                        <SearchableSelect
                          value={memberRoleFilter}
                          onChange={setMemberRoleFilter}
                          searchPlaceholder="Tìm vai trò..."
                          options={[
                            { value: 'ALL', label: 'Tất cả vai trò' },
                            ...availableMemberRoles.map((r) => ({ value: r, label: r })),
                          ]}
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <GlassDatePicker
                            value={memberFromDate}
                            onChange={setMemberFromDate}
                            placeholder="Từ ngày"
                            ariaLabel="Nhân sự từ ngày"
                          />
                          <GlassDatePicker
                            value={memberToDate}
                            onChange={setMemberToDate}
                            placeholder="Đến ngày"
                            ariaLabel="Nhân sự đến ngày"
                          />
                        </div>
                      </div>

                      {memberPagination.pageItems.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-500">
                          Không có thành viên nào phù hợp bộ lọc.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {memberPagination.pageItems.map((m) => {
                            const isSelf = m.id === user?.id;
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
                                    {m.email} • Tạo ngày {m.createdAt.slice(0, 10)}
                                  </p>
                                </div>

                                {isRootAdmin ? (
                                  <button
                                    type="button"
                                    disabled={isSelf || isBusy}
                                    onClick={() =>
                                      openUserStatusConfirm(
                                        overview.organization.id,
                                        m.id,
                                        m.fullName,
                                        !m.isActive,
                                      )
                                    }
                                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-40 ${
                                      m.isActive
                                        ? 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                    }`}
                                  >
                                    {m.isActive ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                                    {m.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isSelf || !m.isActive || isBusy}
                                    onClick={() =>
                                      openUserStatusConfirm(
                                        overview.organization.id,
                                        m.id,
                                        m.fullName,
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

                  {/* TAB B: ORG VALUATION CASES & PROGRESS (FOR BILLING & SUPPORT) */}
                  {detailTab === 'cases' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <div className="relative sm:col-span-2">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            value={caseSearch}
                            onChange={(e) => setCaseSearch(e.target.value)}
                            placeholder="Tìm mã hồ sơ, tài sản, khách hàng..."
                            className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                          />
                        </div>
                        <SearchableSelect
                          value={caseStageFilter}
                          onChange={setCaseStageFilter}
                          searchPlaceholder="Tìm giai đoạn..."
                          options={[
                            { value: 'ALL', label: 'Tất cả giai đoạn' },
                            ...availableCaseStages.map((s) => ({
                              value: s,
                              label: STAGE_SHORT_MAP[s] ?? s,
                            })),
                          ]}
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <GlassDatePicker
                            value={caseFromDate}
                            onChange={setCaseFromDate}
                            placeholder="Từ ngày"
                            ariaLabel="Hồ sơ từ ngày"
                          />
                          <GlassDatePicker
                            value={caseToDate}
                            onChange={setCaseToDate}
                            placeholder="Đến ngày"
                            ariaLabel="Hồ sơ đến ngày"
                          />
                        </div>
                      </div>

                      {casePagination.pageItems.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-500">
                          Tổ chức này chưa có hồ sơ thẩm định nào trong bộ lọc.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {casePagination.pageItems.map((c) => {
                            const pct = c.stageProgressPct ?? 14;
                            const stepIdx = c.stageIndex ?? 1;
                            const sla = c.slaState ?? 'ON_TRACK';
                            return (
                              <div
                                key={c.id}
                                className="rounded-2xl border border-white/90 bg-white/85 p-3.5 text-xs"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-[200px] flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono font-black text-[#2f6fed]">
                                        {c.caseCode}
                                      </span>
                                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                        {c.assetClass}
                                      </span>
                                      <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#2f6fed]">
                                        {STAGE_SHORT_MAP[c.currentStage] ?? c.currentStage}
                                      </span>
                                      <span
                                        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                          sla === 'BREACHED'
                                            ? 'bg-rose-100 text-rose-700'
                                            : sla === 'WARNING'
                                              ? 'bg-amber-100 text-amber-800'
                                              : 'bg-emerald-100 text-emerald-700'
                                        }`}
                                      >
                                        {sla === 'BREACHED' ? (
                                          <AlertTriangle className="h-2.5 w-2.5" />
                                        ) : sla === 'WARNING' ? (
                                          <Clock className="h-2.5 w-2.5" />
                                        ) : (
                                          <CheckCircle2 className="h-2.5 w-2.5" />
                                        )}
                                        {sla === 'BREACHED'
                                          ? 'Quá hạn'
                                          : sla === 'WARNING'
                                            ? 'Cảnh báo'
                                            : 'Đúng hạn'}
                                      </span>
                                    </div>
                                    <p className="mt-1 font-bold text-slate-900">{c.assetName}</p>
                                    <p className="text-[11px] text-slate-500">
                                      Khách hàng: {c.clientName} • Hạn SLA: {c.slaDeadlineAt.slice(0, 10)}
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
                                      {(c.valuationDate ?? c.createdAt).slice(0, 10)}
                                    </p>
                                  </div>
                                </div>

                                {/* Stage Progress Bar */}
                                <div className="mt-2.5 flex items-center gap-2">
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                                    <div
                                      style={{ width: `${pct}%` }}
                                      className="h-full rounded-full bg-gradient-to-r from-[#b8821f] via-[#e4b84d] to-[#2f6fed]"
                                    />
                                  </div>
                                  <span className="font-mono text-[10px] font-extrabold text-slate-600">
                                    Bước {stepIdx}/7 ({pct}%)
                                  </span>
                                </div>
                              </div>
                            );
                          })}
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

                  {/* TAB C: ORGANIZATION CASE LOGS */}
                  {detailTab === 'logs' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <div className="relative sm:col-span-2">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            value={logSearch}
                            onChange={(e) => setLogSearch(e.target.value)}
                            placeholder="Tìm hành động, người thao tác, lý do..."
                            className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                          />
                        </div>
                        <GlassDatePicker
                          value={logFromDate}
                          onChange={setLogFromDate}
                          placeholder="Từ ngày"
                          ariaLabel="Nhật ký tổ chức từ ngày"
                        />
                        <GlassDatePicker
                          value={logToDate}
                          onChange={setLogToDate}
                          placeholder="Đến ngày"
                          ariaLabel="Nhật ký tổ chức đến ngày"
                        />
                      </div>

                      {logPagination.pageItems.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-500">
                          Chưa có bản ghi nhật ký hồ sơ nào trong khoảng thời gian đã chọn.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {logPagination.pageItems.map((log) => {
                            const reason = extractReasonFromPayload(log.payloadJson);
                            return (
                              <div
                                key={log.id}
                                className="rounded-2xl border border-white/90 bg-white/85 p-3 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono text-[10px] font-bold text-slate-400">
                                      #{log.sequenceNo}
                                    </span>
                                    <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#2f6fed]">
                                      {log.action}
                                    </span>
                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                      {log.entityType}
                                    </span>
                                  </div>
                                  <span className="font-mono text-[10px] text-slate-500">
                                    {log.createdAt.slice(0, 19).replace('T', ' ')}
                                  </span>
                                </div>
                                <p className="mt-1 text-[11px] font-semibold text-slate-800">
                                  {log.actorName}{' '}
                                  <span className="font-mono font-normal text-slate-500">
                                    ({log.actorEmail} • {log.actorRole})
                                  </span>
                                </p>
                                {reason && (
                                  <p className="mt-1 rounded-xl bg-amber-50/80 px-2.5 py-1.5 text-[11px] font-medium text-amber-950">
                                    Ghi chú / Nguyên do: {reason}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <DataTablePagination
                        totalItems={logPagination.totalItems}
                        page={logPagination.page}
                        pageSize={logPagination.pageSize}
                        onPageChange={logPagination.setPage}
                        onPageSizeChange={logPagination.setPageSize}
                      />
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      )}

      <ActionConfirmModal
        open={Boolean(pendingAction && confirmConfig)}
        config={confirmConfig}
        busy={Boolean(busyKey)}
        onCancel={() => {
          setPendingAction(null);
          setConfirmConfig(null);
        }}
        onConfirm={executePendingAction}
      />
    </AppShell>
  );
}

export default function OrganizationsGovernancePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs font-semibold text-slate-500">
          Đang tải trang Quản trị Tổ chức...
        </div>
      }
    >
      <OrganizationsGovernanceInner />
    </Suspense>
  );
}
