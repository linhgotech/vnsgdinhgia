'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  VNSG_STAGE_ORDER,
  type VnsgCaseStage,
  type VnsgSlaState,
} from '@valuos/shared-types';
import {
  ArrowRight,
  AlertTriangle,
  Clock,
  CheckCircle2,
  ShieldCheck,
  FileText,
  Building2,
  Copy,
  Check,
  Search,
  Layers,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import {
  OrgAssetColumnChart,
  RealtimeTrafficLineChart,
  type AdminLiveSessionRow,
  type AdminOrgColumnRow,
  type AdminTrafficHourPoint,
} from '@/components/admin/admin-analytics-charts';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import { useRbac } from '@/hooks/use-rbac';
import { vnsgApiRequest } from '@/lib/api-client';

interface DashboardSummaryDto {
  actorRole: string;
  totalCases: number;
  myAssignedCount: number;
  certificatesCount: number;
  totalConcludedBillionVnd: number;
  slaComplianceRate: number;
  slaBreakdown: { onTrack: number; warning: number; breached: number };
  stageCounts: Record<string, number>;
  assetCounts: Record<string, number>;
  bottlenecks: Array<{
    caseId: string;
    caseCode: string;
    assetName: string;
    slaState: VnsgSlaState;
    reason: string;
    stage: string;
  }>;
}

interface CaseListItem {
  id: string;
  caseCode: string;
  assetClass: string;
  assetName: string;
  clientName: string;
  currentStage: VnsgCaseStage;
  valuationDate?: string;
  createdAt?: string;
  slaDeadlineAt: string;
  slaState: VnsgSlaState;
  assignedAppraiser?: { id: string; fullName: string } | null;
  mandatoryChecklistProgress: string;
  verifiedComparablesCount: number;
  finalConcludedValueVnd: string | null;
}

interface AssetGroupOption {
  code: string;
  shortCode: string;
  name: string;
  legalRef: string;
  colorHex: string;
  isSystemCore: boolean;
}

interface AdminAnalyticsOverviewDto {
  totals: {
    totalOrganizations: number;
    activeOrganizations: number;
    totalUsers: number;
    totalCases: number;
    completedCases: number;
    overdueCases: number;
    totalCertificates: number;
  };
  organizations: Array<{ id: string; code: string; legalName: string }>;
  assetGroups: Array<{
    code: string;
    shortCode: string;
    name: string;
    colorHex: string;
    isSystemCore: boolean;
  }>;
  columnChartData: AdminOrgColumnRow[];
  traffic: {
    liveUsersCount: number;
    liveOrgsCount: number;
    totalRequests24h: number;
    activeSessions: AdminLiveSessionRow[];
    hourlySeries24h: AdminTrafficHourPoint[];
  };
}

const DEFAULT_ASSET_GROUPS: AssetGroupOption[] = [
  { code: 'REAL_ESTATE', shortCode: 'BĐS', name: 'Bất động sản', legalRef: 'TT 42', colorHex: '#3B7BF8', isSystemCore: true },
  { code: 'MACHINERY', shortCode: 'MMTB', name: 'Máy móc thiết bị', legalRef: 'TT 32', colorHex: '#8B5CF6', isSystemCore: true },
  { code: 'VEHICLE', shortCode: 'PTVT', name: 'Phương tiện vận tải', legalRef: 'TT 32', colorHex: '#0EA5E9', isSystemCore: true },
  { code: 'ENTERPRISE', shortCode: 'DN', name: 'Doanh nghiệp', legalRef: 'TT 36', colorHex: '#F59E0B', isSystemCore: true },
  { code: 'INTANGIBLE', shortCode: 'VH', name: 'Tài sản vô hình', legalRef: 'TT 37', colorHex: '#EC4899', isSystemCore: true },
];

const STAGE_SHORT: Record<VnsgCaseStage, string> = {
  STAGE_1_INTAKE_CONTRACT: 'S1 Tiếp nhận',
  STAGE_2_CHECKLIST_OCR: 'S2 Checklist',
  STAGE_3_FIELD_SURVEY: 'S3 Hiện trường',
  STAGE_4_MARKET_COMPDB: 'S4 TSSS GIS',
  STAGE_5_CALCULATION_AUTODOC: 'S5 Tính giá',
  STAGE_6_QA_SIGNING: 'S6 QA & Ký số',
  STAGE_7_ARCHIVE_FLYWHEEL: 'S7 WORM 10N',
};

export default function RoleDashboardPage() {
  const router = useRouter();
  const { user, isPlatformAdmin } = useRbac();

  // ============================================================================
  // STATE A: PLATFORM ADMIN EXECUTIVE ANALYTICS (ROOT_ADMIN & SUPER_ADMIN)
  // ============================================================================
  const [adminOverview, setAdminOverview] = useState<AdminAnalyticsOverviewDto | null>(null);
  const [adminTenantFilter, setAdminTenantFilter] = useState('ALL');
  const [adminAssetFilter, setAdminAssetFilter] = useState('ALL');
  const [adminFromDate, setAdminFromDate] = useState('');
  const [adminToDate, setAdminToDate] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminProgress, setAdminProgress] = useState(0);

  // ============================================================================
  // STATE B: ORGANIZATION USER WORKSPACE DASHBOARD
  // ============================================================================
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [assetGroups, setAssetGroups] = useState<AssetGroupOption[]>(DEFAULT_ASSET_GROUPS);
  const [orgLoading, setOrgLoading] = useState(false);
  const [orgProgress, setOrgProgress] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  // Organization Dashboard Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [assetFilter, setAssetFilter] = useState('ALL');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [slaFilter, setSlaFilter] = useState<'ALL' | VnsgSlaState>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadAdminOverview = useCallback(async () => {
    if (!user || !isPlatformAdmin) return;
    setAdminLoading(true);
    setAdminProgress(35);
    try {
      const qs = new URLSearchParams({
        ...(adminTenantFilter !== 'ALL' ? { tenantId: adminTenantFilter } : {}),
        ...(adminAssetFilter !== 'ALL' ? { assetGroupCode: adminAssetFilter } : {}),
        ...(adminFromDate ? { fromDate: adminFromDate } : {}),
        ...(adminToDate ? { toDate: adminToDate } : {}),
      });
      setAdminProgress(72);
      const res = await vnsgApiRequest<AdminAnalyticsOverviewDto>(
        `/admin/analytics/overview?${qs.toString()}`,
        { suppressGlobalProgress: true },
      );
      setAdminOverview(res);
      setAdminProgress(100);
    } catch {
      // ignore transient error
    } finally {
      window.setTimeout(() => {
        setAdminLoading(false);
        setAdminProgress(0);
      }, 240);
    }
  }, [user, isPlatformAdmin, adminTenantFilter, adminAssetFilter, adminFromDate, adminToDate]);

  const loadOrgDashboard = useCallback(async () => {
    if (!user || isPlatformAdmin) return;
    setOrgLoading(true);
    setOrgProgress(35);
    try {
      const [sumRes, caseRes, groupRes] = await Promise.all([
        vnsgApiRequest<DashboardSummaryDto>('/cases/dashboard-summary', {
          suppressGlobalProgress: true,
        }),
        vnsgApiRequest<CaseListItem[]>('/cases', { suppressGlobalProgress: true }),
        vnsgApiRequest<AssetGroupOption[]>('/asset-groups', {
          suppressGlobalProgress: true,
        }).catch(() => DEFAULT_ASSET_GROUPS),
      ]);
      setSummary(sumRes);
      setCases(caseRes);
      if (groupRes.length > 0) setAssetGroups(groupRes);
      setOrgProgress(100);
    } catch {
      // ignore transient error
    } finally {
      window.setTimeout(() => {
        setOrgLoading(false);
        setOrgProgress(0);
      }, 240);
    }
  }, [user, isPlatformAdmin]);

  useEffect(() => {
    if (!user) return;
    if (isPlatformAdmin) {
      void loadAdminOverview();
      const t = window.setInterval(() => {
        void loadAdminOverview();
      }, 30_000);
      return () => window.clearInterval(t);
    }
    void loadOrgDashboard();
    return undefined;
  }, [user, isPlatformAdmin, loadAdminOverview, loadOrgDashboard]);

  const assetGroupMap = useMemo(() => {
    const map = new Map<string, AssetGroupOption>();
    for (const g of assetGroups) map.set(g.code, g);
    return map;
  }, [assetGroups]);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (assetFilter !== 'ALL' && c.assetClass !== assetFilter) return false;
      if (stageFilter !== 'ALL' && c.currentStage !== stageFilter) return false;
      if (slaFilter !== 'ALL' && c.slaState !== slaFilter) return false;
      const dayIso = (c.valuationDate ?? c.createdAt ?? '').slice(0, 10);
      if (fromDate && dayIso && dayIso < fromDate) return false;
      if (toDate && dayIso && dayIso > toDate) return false;
      if (q && !`${c.caseCode} ${c.assetName} ${c.clientName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [cases, searchQuery, assetFilter, stageFilter, slaFilter, fromDate, toDate]);

  const casesPagination = usePaginatedList(filteredCases, 5);

  function handleCopyOrgCode() {
    if (!user?.tenantCode) return;
    void navigator.clipboard?.writeText(user.tenantCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  }

  // ============================================================================
  // VIEW 1: PLATFORM ADMIN GOVERNANCE DASHBOARD (ROOT_ADMIN & SUPER_ADMIN)
  // ============================================================================
  if (isPlatformAdmin) {
    return (
      <AppShell
        requireAuth
        title="Tổng quan Quản trị Hệ thống"
        subtitle="Giám sát tổng thể Tổ chức, Nhóm Tài sản pháp lý và Lưu lượng truy cập thực tế 24h"
        headerAction={
          <IconRefreshButton
            onClick={() => void loadAdminOverview()}
            loading={adminLoading}
            title="Làm mới số liệu toàn hệ thống"
          />
        }
      >
        <div className="space-y-5">
          <SystemProgressBar
            visible={adminLoading}
            progress={adminProgress}
            label="Đang tổng hợp biểu đồ hồ sơ các Tổ chức & lưu lượng truy cập thực tế..."
          />

          {/* Platform Governance Identity Banner (KHÔNG thuộc công ty nào) */}
          <div className="vnsg-hologram-card rounded-[26px] p-5 sm:p-6">
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center">
                  <Image
                    src="/brand/logo-icon-192.png"
                    alt="ĐỊNH GIÁ"
                    width={48}
                    height={48}
                    className="h-full w-full object-contain drop-shadow-[0_4px_12px_rgba(180,124,24,0.45)]"
                  />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#8f6015]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#c58e24]" />
                    Không gian Quản trị Tổng thể Nền tảng
                  </span>
                  <h2 className="mt-1 text-lg font-black text-slate-900 sm:text-xl">
                    Xin chào, {user?.fullName}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {user?.permissions?.roleLabelVi} • Không trực thuộc doanh nghiệp TĐG, tách biệt hoàn toàn khỏi nghiệp vụ định giá.
                  </p>
                </div>
              </div>

              {/* Platform KPIs */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-2xl bg-white/85 px-4 py-2.5 text-center shadow-xs">
                  <p className="font-mono text-lg font-black text-[#1d4ed8]">
                    {adminOverview?.totals.activeOrganizations ?? 0}/
                    {adminOverview?.totals.totalOrganizations ?? 0}
                  </p>
                  <p className="text-[10px] font-bold text-slate-600">Tổ chức hoạt động</p>
                </div>
                <div className="rounded-2xl bg-white/85 px-4 py-2.5 text-center shadow-xs">
                  <p className="font-mono text-lg font-black text-slate-900">
                    {adminOverview?.totals.totalUsers ?? 0}
                  </p>
                  <p className="text-[10px] font-bold text-slate-600">Nhân sự Tổ chức</p>
                </div>
                <div className="rounded-2xl bg-white/85 px-4 py-2.5 text-center shadow-xs">
                  <p className="font-mono text-lg font-black text-[#8f6015]">
                    {adminOverview?.totals.totalCases ?? 0}
                  </p>
                  <p className="text-[10px] font-bold text-slate-600">Hồ sơ đang lọc</p>
                </div>
                <div className="rounded-2xl bg-emerald-50/95 px-4 py-2.5 text-center shadow-xs">
                  <p className="font-mono text-lg font-black text-emerald-700">
                    {adminOverview?.traffic.liveUsersCount ?? 0}
                  </p>
                  <p className="text-[10px] font-bold text-emerald-800">Đang online</p>
                </div>
              </div>
            </div>
          </div>

          {/* Filter Bar: Tổ chức, Nhóm Tài sản, Từ ngày, Đến ngày */}
          <div className="vnsg-glass-card grid grid-cols-1 gap-3 rounded-[24px] p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Lọc theo Tổ chức
              </label>
              <SearchableSelect
                value={adminTenantFilter}
                onChange={setAdminTenantFilter}
                searchPlaceholder="Tìm nhanh tổ chức..."
                options={[
                  { value: 'ALL', label: 'Tất cả Tổ chức trên hệ thống' },
                  ...(adminOverview?.organizations ?? []).map((o) => ({
                    value: o.id,
                    label: `${o.code} — ${o.legalName}`,
                  })),
                ]}
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Lọc theo Nhóm Tài sản pháp lý
              </label>
              <SearchableSelect
                value={adminAssetFilter}
                onChange={setAdminAssetFilter}
                searchPlaceholder="Tìm nhóm tài sản..."
                options={[
                  { value: 'ALL', label: 'Tất cả Nhóm Tài sản' },
                  ...(adminOverview?.assetGroups ?? []).map((g) => ({
                    value: g.code,
                    label: `${g.shortCode} — ${g.name}`,
                  })),
                ]}
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Từ ngày thực hiện hồ sơ
              </label>
              <GlassDatePicker
                value={adminFromDate}
                onChange={setAdminFromDate}
                allowClear
                placeholder="Từ ngày"
                maxDate={adminToDate || undefined}
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Đến ngày thực hiện hồ sơ
              </label>
              <GlassDatePicker
                value={adminToDate}
                onChange={setAdminToDate}
                allowClear
                placeholder="Đến ngày"
                minDate={adminFromDate || undefined}
              />
            </div>
          </div>

          {/* Interactive Column Chart (Cases per Asset Group per Organization) */}
          <OrgAssetColumnChart
            data={adminOverview?.columnChartData ?? []}
            assetGroups={adminOverview?.assetGroups ?? []}
            onSelectOrg={(tid) => router.push(`/organizations?org=${encodeURIComponent(tid)}`)}
          />

          {/* Realtime Traffic Line Chart + Live Online Users */}
          <RealtimeTrafficLineChart
            hourlySeries={adminOverview?.traffic.hourlySeries24h ?? []}
            liveSessions={adminOverview?.traffic.activeSessions ?? []}
            liveUsersCount={adminOverview?.traffic.liveUsersCount ?? 0}
            liveOrgsCount={adminOverview?.traffic.liveOrgsCount ?? 0}
            totalRequests24h={adminOverview?.traffic.totalRequests24h ?? 0}
          />
        </div>
      </AppShell>
    );
  }

  // ============================================================================
  // VIEW 2: ORGANIZATION WORKSPACE DASHBOARD (KHÔNG TRÙNG LẶP BUTTON MENU)
  // ============================================================================
  return (
    <AppShell
      requireAuth
      onGlobalSearch={setSearchQuery}
      headerAction={
        <IconRefreshButton
          onClick={() => void loadOrgDashboard()}
          loading={orgLoading}
          title="Làm mới bảng điều khiển Tổ chức"
        />
      }
    >
      <div className="space-y-5">
        <SystemProgressBar
          visible={orgLoading}
          progress={orgProgress}
          label="Đang đồng bộ số liệu hồ sơ và tiến độ SLA của Tổ chức..."
        />

        {/* Hero Welcome Card (Sạch gọn — KHÔNG lặp nút Khởi tạo Hồ sơ hay nút Nhân sự đã có trên menu) */}
        <section className="vnsg-hologram-card rounded-[26px] p-5 sm:p-6">
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center">
                <Image
                  src="/brand/logo-icon-192.png"
                  alt="ĐỊNH GIÁ"
                  width={48}
                  height={48}
                  className="h-full w-full object-contain drop-shadow-[0_4px_12px_rgba(180,124,24,0.45)]"
                />
              </div>
              <div>
                <h1 className="text-lg font-black text-slate-900 sm:text-xl">
                  Xin chào, {user?.fullName}
                </h1>
                <p className="mt-0.5 text-xs font-semibold text-slate-600">
                  {user?.permissions?.dashboardSubtitle}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-[11px] font-extrabold text-slate-800 shadow-xs">
                    <Building2 className="h-3.5 w-3.5 text-[#2f6fed]" />
                    {user?.tenantName}
                  </span>
                  {user?.tenantTaxCode && (
                    <span className="rounded-full bg-amber-100/90 px-2.5 py-1 font-mono text-[10px] font-extrabold text-[#7a5010]">
                      MST: {user.tenantTaxCode}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyOrgCode}
                    title="Sao chép Mã tổ chức"
                    className="inline-flex items-center gap-1 rounded-full bg-blue-50/90 px-2.5 py-1 font-mono text-[10px] font-extrabold text-[#1d4ed8] hover:bg-blue-100"
                  >
                    {copiedCode ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                    {user?.tenantCode}
                  </button>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-3 py-1 text-[11px] font-bold text-[#2f6fed]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {user?.permissions?.roleLabelVi ?? user?.role}
                  </span>
                </div>
              </div>
            </div>

            {/* 4 Key KPIs */}
            <div className="grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4 lg:w-auto">
              <div className="rounded-2xl bg-white/85 px-4 py-2.5 text-center shadow-xs">
                <p className="font-mono text-lg font-black text-[#1d4ed8]">
                  {summary?.totalCases ?? cases.length}
                </p>
                <p className="text-[10px] font-bold text-slate-600">Tổng hồ sơ</p>
              </div>
              <div className="rounded-2xl bg-white/85 px-4 py-2.5 text-center shadow-xs">
                <p className="font-mono text-lg font-black text-slate-900">
                  {summary?.myAssignedCount ?? 0}
                </p>
                <p className="text-[10px] font-bold text-slate-600">Đang phụ trách</p>
              </div>
              <div className="rounded-2xl bg-white/85 px-4 py-2.5 text-center shadow-xs">
                <p className="font-mono text-lg font-black text-[#8f6015]">
                  {summary?.certificatesCount ?? 0}
                </p>
                <p className="text-[10px] font-bold text-slate-600">Chứng thư cấp</p>
              </div>
              <div className="rounded-2xl bg-emerald-50/90 px-4 py-2.5 text-center shadow-xs">
                <p className="font-mono text-lg font-black text-emerald-700">
                  {summary?.slaComplianceRate ?? 100}%
                </p>
                <p className="text-[10px] font-bold text-emerald-800">Đúng hạn SLA</p>
              </div>
            </div>
          </div>
        </section>

        {/* Main 2-Column Clean Workspace Overview (Quy hoạch lại khoa học các mục ở Hình 1) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Asset Structure + Urgent SLA Action Queue */}
          <div className="space-y-5 lg:col-span-4">
            {/* 1. Cơ cấu Hồ sơ theo Nhóm Tài sản (Động — gồm cả nhóm riêng tổ chức, bấm lọc nhanh) */}
            <section className="vnsg-glass-card rounded-[24px] p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-slate-800">
                  <Layers className="h-4 w-4 text-[#2f6fed]" />
                  Cơ cấu Hồ sơ theo Nhóm Tài sản
                </h2>
                {assetFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setAssetFilter('ALL')}
                    className="text-[10px] font-bold text-[#2f6fed] hover:underline"
                  >
                    Xem tất cả
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
                {assetGroups.map((g) => {
                  const count = cases.filter((c) => c.assetClass === g.code).length;
                  const active = assetFilter === g.code;
                  return (
                    <button
                      key={g.code}
                      type="button"
                      onClick={() => setAssetFilter((prev) => (prev === g.code ? 'ALL' : g.code))}
                      className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-[#2f6fed] bg-blue-50/85 shadow-sm'
                          : 'border-white/90 bg-white/80 hover:border-blue-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: g.colorHex }}
                          />
                          <span className="truncate text-xs font-black text-slate-900">
                            {g.shortCode}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-slate-500">{g.name}</p>
                      </div>
                      <span className="font-mono text-base font-black text-[#1d4ed8]">{count}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Hồ sơ Cần Xử lý Gấp (Quá hạn & Thiếu Pháp lý) — Gọn sạch, không lặp nút menu dưới chân */}
            <section className="vnsg-glass-card rounded-[24px] p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                    <AlertTriangle className="h-4 w-4 text-rose-600" />
                    Hồ sơ Cần Xử lý Gấp
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Ưu tiên hồ sơ quá hạn SLA, thiếu chứng từ bắt buộc hoặc chưa đủ 03 TSSS TT 31
                  </p>
                </div>
                <span className="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-rose-100 px-2 font-mono text-xs font-black text-rose-700">
                  {summary?.bottlenecks.length ?? 0}
                </span>
              </div>

              {!summary || summary.bottlenecks.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 p-5 text-center">
                  <CheckCircle2 className="mx-auto mb-1.5 h-6 w-6 text-emerald-600" />
                  <p className="text-xs font-bold text-emerald-900">
                    Không có hồ sơ quá hạn hoặc điểm nghẽn pháp lý.
                  </p>
                </div>
              ) : (
                <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                  {summary.bottlenecks.map((b) => (
                    <Link
                      key={b.caseId}
                      href={`/cases/${b.caseId}`}
                      className="group flex items-start justify-between gap-2 rounded-2xl border border-rose-100 bg-white/90 p-3 transition hover:border-rose-300 hover:bg-rose-50/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-black text-[#1d4ed8]">
                            {b.caseCode}
                          </span>
                          <span className="h-2 w-2 rounded-full bg-rose-500" />
                        </div>
                        <p className="mt-0.5 truncate text-xs font-extrabold text-slate-900">
                          {b.assetName}
                        </p>
                        <p className="mt-0.5 text-[11px] font-semibold text-rose-700">{b.reason}</p>
                      </div>
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#2f6fed]" />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Full Filtered Case List (Tên hồ sơ, Nhóm Tài sản, Giai đoạn, Từ ngày - Đến ngày) */}
          <section className="vnsg-glass-card rounded-[24px] p-5 lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
                  <FileText className="h-4 w-4 text-[#2f6fed]" />
                  Danh mục Hồ sơ Đang Triển khai của Tổ chức
                </h2>
                <p className="text-[11px] text-slate-500">
                  Lọc theo tên hồ sơ, nhóm tài sản, trạng thái SLA và khoảng ngày thực hiện
                </p>
              </div>

              {/* SLA Status Pills */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                {(
                  [
                    { id: 'ALL', label: `Tất cả (${cases.length})` },
                    { id: 'ON_TRACK', label: 'Đúng hạn' },
                    { id: 'WARNING', label: 'Cảnh báo SLA' },
                    { id: 'BREACHED', label: 'Quá hạn' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setSlaFilter(pill.id)}
                    className={`rounded-full px-3 py-1 transition ${
                      slaFilter === pill.id
                        ? 'vnsg-cobalt-btn'
                        : 'bg-white/85 text-slate-600 hover:bg-white'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Complete Filter Bar: Tên, Nhóm Tài sản, Giai đoạn, Từ ngày, Đến ngày */}
            <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên hồ sơ, mã, KH..."
                  className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                />
              </div>
              <div>
                <SearchableSelect
                  value={assetFilter}
                  onChange={setAssetFilter}
                  searchPlaceholder="Nhóm tài sản..."
                  options={[
                    { value: 'ALL', label: 'Mọi nhóm tài sản' },
                    ...assetGroups.map((g) => ({ value: g.code, label: `${g.shortCode} — ${g.name}` })),
                  ]}
                />
              </div>
              <div>
                <SearchableSelect
                  value={stageFilter}
                  onChange={setStageFilter}
                  searchPlaceholder="Giai đoạn..."
                  options={[
                    { value: 'ALL', label: 'Tất cả 7 giai đoạn' },
                    ...VNSG_STAGE_ORDER.map((st) => ({ value: st, label: STAGE_SHORT[st] })),
                  ]}
                />
              </div>
              <div>
                <GlassDatePicker
                  value={fromDate}
                  onChange={setFromDate}
                  allowClear
                  placeholder="Từ ngày"
                  maxDate={toDate || undefined}
                />
              </div>
              <div>
                <GlassDatePicker
                  value={toDate}
                  onChange={setToDate}
                  allowClear
                  placeholder="Đến ngày"
                  minDate={fromDate || undefined}
                />
              </div>
            </div>

            {casesPagination.pageItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-10 text-center text-xs font-semibold text-slate-500">
                Không có hồ sơ nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="space-y-2.5">
                {casesPagination.pageItems.map((c) => {
                  const ag = assetGroupMap.get(c.assetClass);
                  return (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/95 bg-white/85 p-3.5 shadow-xs transition hover:border-blue-200"
                    >
                      <div className="flex min-w-[210px] flex-1 items-start gap-2.5">
                        <span
                          className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: ag?.colorHex ?? '#2F6FED' }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-black text-[#1d4ed8]">
                              {c.caseCode}
                            </span>
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                              {ag?.shortCode ?? c.assetClass}
                            </span>
                            <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8]">
                              {STAGE_SHORT[c.currentStage] ?? c.currentStage}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs font-extrabold text-slate-900">
                            {c.assetName}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {c.clientName}
                            {c.valuationDate
                              ? ` • Ngày TĐG: ${new Date(c.valuationDate).toLocaleDateString('vi-VN')}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right text-[11px]">
                          <p className="font-mono font-extrabold text-slate-900">
                            {c.finalConcludedValueVnd
                              ? `${(Number(c.finalConcludedValueVnd) / 1e9).toFixed(2)} tỷ`
                              : 'Đang tính'}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            Checklist {c.mandatoryChecklistProgress} • TSSS {c.verifiedComparablesCount}/3
                          </p>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                            c.slaState === 'BREACHED'
                              ? 'bg-rose-50 text-rose-700'
                              : c.slaState === 'WARNING'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {c.slaState === 'BREACHED' ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : c.slaState === 'WARNING' ? (
                            <Clock className="h-3 w-3" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {c.slaState === 'BREACHED'
                            ? 'Quá hạn'
                            : c.slaState === 'WARNING'
                              ? 'Sắp hạn'
                              : 'Đúng hạn'}
                        </span>

                        <Link
                          href={`/cases/${c.id}`}
                          className="vnsg-cobalt-btn rounded-full px-3.5 py-1.5 text-[11px] font-extrabold"
                        >
                          Chi tiết
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <DataTablePagination
              totalItems={casesPagination.totalItems}
              page={casesPagination.page}
              pageSize={casesPagination.pageSize}
              onPageChange={casesPagination.setPage}
              onPageSizeChange={casesPagination.setPageSize}
            />
          </section>
        </div>
      </div>
    </AppShell>
  );
}
