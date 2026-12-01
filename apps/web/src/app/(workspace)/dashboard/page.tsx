'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  VNSG_STAGE_ORDER,
  type VnsgAssetClass,
  type VnsgCaseStage,
  type VnsgOrgStaffCreatableRole,
  type VnsgSlaState,
} from '@valuos/shared-types';
import {
  Plus,
  ArrowRight,
  AlertTriangle,
  Clock,
  CheckCircle2,
  ShieldCheck,
  Calculator,
  Award,
  MapPinned,
  Smartphone,
  FileText,
  Sparkles,
  Building2,
  Copy,
  Check,
  UserPlus,
  Eye,
  EyeOff,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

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
  assetClass: VnsgAssetClass;
  assetName: string;
  clientName: string;
  currentStage: VnsgCaseStage;
  slaDeadlineAt: string;
  slaState: VnsgSlaState;
  assignedAppraiser?: { id: string; fullName: string } | null;
  mandatoryChecklistProgress: string;
  verifiedComparablesCount: number;
  finalConcludedValueVnd: string | null;
}

const ASSET_META: Record<
  VnsgAssetClass,
  { short: string; label: string; law: string; dot: string; bar: string }
> = {
  REAL_ESTATE: { short: 'BĐS', label: 'Bất động sản', law: 'TT 42', dot: 'bg-[#3b7bf8]', bar: 'from-[#93c5fd] to-[#3b7bf8]' },
  MACHINERY: { short: 'MMTB', label: 'Máy móc TB', law: 'TT 32', dot: 'bg-[#8b5cf6]', bar: 'from-[#ddd6fe] to-[#8b5cf6]' },
  VEHICLE: { short: 'PTVT', label: 'Phương tiện', law: 'TT 32', dot: 'bg-[#0ea5e9]', bar: 'from-[#bae6fd] to-[#0ea5e9]' },
  ENTERPRISE: { short: 'DN', label: 'Doanh nghiệp', law: 'TT 36', dot: 'bg-[#f59e0b]', bar: 'from-[#fde68a] to-[#f59e0b]' },
  INTANGIBLE: { short: 'VH', label: 'TS Vô hình', law: 'TT 37', dot: 'bg-[#ec4899]', bar: 'from-[#fbcfe8] to-[#ec4899]' },
};

const STAGE_SHORT: Record<VnsgCaseStage, string> = {
  STAGE_1_INTAKE_CONTRACT: 'S1 Tiếp nhận',
  STAGE_2_CHECKLIST_OCR: 'S2 Checklist',
  STAGE_3_FIELD_SURVEY: 'S3 Khảo sát',
  STAGE_4_MARKET_COMPDB: 'S4 GIS TSSS',
  STAGE_5_CALCULATION_AUTODOC: 'S5 Tính giá',
  STAGE_6_QA_SIGNING: 'S6 QA & Ký số',
  STAGE_7_ARCHIVE_FLYWHEEL: 'S7 WORM 10Y',
};

const ORG_STAFF_ROLES: Array<{ value: VnsgOrgStaffCreatableRole; label: string; desc: string }> = [
  { value: 'DEPUTY_DIRECTOR', label: 'Phó Giám đốc Doanh nghiệp TĐG', desc: 'Điều hành & Ký số Chứng thư cùng Giám đốc' },
  { value: 'LICENSED_APPRAISER', label: 'Thẩm định viên về giá (Thẻ BTC)', desc: 'Chốt giá Decimal, Kiểm định NĐ 78 & Ký Chứng thư' },
  { value: 'QC_MANAGER', label: 'Trưởng phòng QA/QC', desc: 'Soát xét Tầng 2 độc lập (SoD) & Trả lại hồ sơ' },
  { value: 'APPRAISER_STAFF', label: 'Chuyên viên Thẩm định & Khảo sát', desc: 'Checklist OCR, Khảo sát PWA, TSSS GIS & Bảng tính' },
  { value: 'CS_ADMIN', label: 'Điều phối & Tiếp nhận (CS)', desc: 'Tiếp nhận Stage 1 ≤ 30m & Kiểm tra XĐLI' },
  { value: 'CLIENT_BANK', label: 'Đối tác Ngân hàng / Khách hàng', desc: 'Gửi hồ sơ yêu cầu, Theo dõi SLA & Nhận Chứng thư' },
];

export default function ExecutiveRoleDashboardPage() {
  const { user, canCreateCase, canCreateOrgUsers } = useRbac();
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [slaTab, setSlaTab] = useState<'ALL' | 'ON_TRACK' | 'WARNING' | 'BREACHED'>('ALL');
  const [assetFilter, setAssetFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [copiedTenantCode, setCopiedTenantCode] = useState(false);

  // Business Owner Quick Staff Creation Card (Req 4a)
  const [staffPanelOpen, setStaffPanelOpen] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<VnsgOrgStaffCreatableRole>('APPRAISER_STAFF');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPw, setShowStaffPw] = useState(false);
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [createdStaffHandoff, setCreatedStaffHandoff] = useState<{
    fullName: string;
    email: string;
    password: string;
    roleLabel: string;
    tenantCode: string;
    tenantName: string;
  } | null>(null);
  const [copiedHandoff, setCopiedHandoff] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    Promise.all([
      vnsgApiRequest<DashboardSummaryDto>('/cases/dashboard-summary'),
      vnsgApiRequest<CaseListItem[]>('/cases'),
    ])
      .then(([sumRes, listRes]) => {
        if (!active) return;
        setSummary(sumRes);
        setCases(listRes);
      })
      .catch(() => {
        if (!active) return;
        setSummary({
          actorRole: user.role,
          totalCases: 0,
          myAssignedCount: 0,
          certificatesCount: 0,
          totalConcludedBillionVnd: 0,
          slaComplianceRate: 100,
          slaBreakdown: { onTrack: 0, warning: 0, breached: 0 },
          stageCounts: Object.fromEntries(VNSG_STAGE_ORDER.map((s) => [s, 0])),
          assetCounts: { REAL_ESTATE: 0, MACHINERY: 0, VEHICLE: 0, ENTERPRISE: 0, INTANGIBLE: 0 },
          bottlenecks: [],
        });
        setCases([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  async function handleCopyOrgCode() {
    if (!user?.tenantCode) return;
    try {
      await navigator.clipboard.writeText(user.tenantCode);
      setCopiedTenantCode(true);
      window.setTimeout(() => setCopiedTenantCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleCreateOrgStaff(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setStaffError(null);
    setCreatedStaffHandoff(null);
    setStaffBusy(true);
    try {
      const cleanedEmail = staffEmail.trim().toLowerCase();
      await vnsgApiRequest('/governance/users', {
        method: 'POST',
        body: {
          fullName: staffName.trim(),
          email: cleanedEmail,
          role: staffRole,
          password: staffPassword,
        },
      });
      const roleLabel =
        ORG_STAFF_ROLES.find((r) => r.value === staffRole)?.label ?? staffRole;
      setCreatedStaffHandoff({
        fullName: staffName.trim(),
        email: cleanedEmail,
        password: staffPassword,
        roleLabel,
        tenantCode: user.tenantCode,
        tenantName: user.tenantName,
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
    } catch (err) {
      setStaffError(
        err instanceof VnsgApiError
          ? err.message
          : 'Không thể tạo tài khoản nhân sự cho tổ chức.',
      );
    } finally {
      setStaffBusy(false);
    }
  }

  async function handleCopyHandoffText() {
    if (!createdStaffHandoff) return;
    const text = [
      `THÔNG TIN ĐĂNG NHẬP HỆ THỐNG ĐỊNH GIÁ TỰ ĐỘNG TOÀN TRÌNH`,
      `- Tổ chức: ${createdStaffHandoff.tenantName} (Mã tổ chức: ${createdStaffHandoff.tenantCode})`,
      `- Họ tên: ${createdStaffHandoff.fullName}`,
      `- Vai trò phân quyền: ${createdStaffHandoff.roleLabel}`,
      `- Gmail đăng nhập: ${createdStaffHandoff.email}`,
      `- Mật khẩu khởi tạo: ${createdStaffHandoff.password}`,
      `(Đăng nhập trực tiếp bằng Gmail & Mật khẩu — hệ thống tự động đưa vào đúng tổ chức của bạn)`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedHandoff(true);
      window.setTimeout(() => setCopiedHandoff(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (slaTab !== 'ALL' && c.slaState !== slaTab) return false;
      if (assetFilter !== 'ALL' && c.assetClass !== assetFilter) return false;
      if (stageFilter !== 'ALL' && c.currentStage !== stageFilter) return false;
      if (
        q &&
        !`${c.caseCode} ${c.assetName} ${c.clientName}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [cases, slaTab, assetFilter, stageFilter, searchQuery]);

  const casesPagination = usePaginatedList(filteredCases, 5);

  const stageValues = VNSG_STAGE_ORDER.map((st) => summary?.stageCounts?.[st] ?? 0);
  const maxStageVal = Math.max(1, ...stageValues);
  const splinePoints = stageValues
    .map((val, idx) => {
      const x = 18 + idx * 46;
      const y = 104 - Math.round((val / maxStageVal) * 76);
      return `${x},${y}`;
    })
    .join(' ');

  const assetEntries = (Object.keys(ASSET_META) as VnsgAssetClass[]).map((key) => ({
    key,
    ...ASSET_META[key],
    count: summary?.assetCounts?.[key] ?? 0,
  }));
  const maxAssetCount = Math.max(1, ...assetEntries.map((a) => a.count));

  return (
    <AppShell requireAuth onGlobalSearch={setSearchQuery}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* ================================================================
            LEFT COLUMN (5 COLS) — ORG HOLOGRAM CARD + STAFF CREATION + 5 ASSETS + SLA
            ================================================================ */}
        <div className="space-y-5 xl:col-span-5">
          {/* Hologram Role & Organization Identity Card */}
          <section className="vnsg-hologram-card rounded-[26px] p-6">
            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center bg-transparent">
                  <Image
                    src="/brand/logo-dinh-gia.png"
                    alt="ĐỊNH GIÁ Tự Động Toàn Trình"
                    width={56}
                    height={56}
                    priority
                    className="h-full w-full object-contain drop-shadow-[0_6px_16px_rgba(140,103,43,0.38)]"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#8c672b]">
                    {user?.tenantName ?? 'ĐỊNH GIÁ Tự Động Toàn Trình'}
                  </p>
                  <h1 className="mt-0.5 text-lg font-black text-slate-900">
                    Xin chào, {user?.fullName}
                  </h1>
                </div>
              </div>
            </div>

            {/* Chi tiết Thông tin Công ty & Mã tổ chức duy nhất */}
            <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/90 bg-white/80 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 shrink-0 text-[#c58e24]" />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Mã tổ chức
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-black tracking-wider text-[#2f6fed]">
                      {user?.tenantCode}
                    </span>
                    {user?.tenantTaxCode && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#7a5010]">
                        MST: {user.tenantTaxCode}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyOrgCode()}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-[#2f6fed] hover:text-[#2f6fed]"
              >
                {copiedTenantCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Đã chép
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Sao chép mã
                  </>
                )}
              </button>
            </div>

            <div className="relative z-10 mt-5">
              <p className="text-xs font-semibold text-slate-600">
                Tổng Giá trị Tài sản Đã Kết luận (Decimal)
              </p>
              <p className="mt-1 font-mono text-3xl font-black tracking-tight text-slate-900">
                {(summary?.totalConcludedBillionVnd ?? 0).toLocaleString('vi-VN')}{' '}
                <span className="text-base font-bold text-[#8c672b]">tỷ VNĐ</span>
              </p>
              <p className="mt-1.5 text-xs text-slate-600">
                {user?.permissions?.dashboardSubtitle}
              </p>
            </div>

            <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1.5 text-[11px] font-bold text-slate-700">
                <ShieldCheck className="h-3.5 w-3.5 text-[#2f6fed]" />
                {user?.permissions?.roleLabelVi ?? user?.role}
              </span>

              <Link
                href={canCreateCase ? '/cases?new=1' : '/cases'}
                className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold"
              >
                {canCreateCase ? (
                  <Plus className="h-3.5 w-3.5" />
                ) : (
                  <ArrowRight className="h-3.5 w-3.5" />
                )}
                {canCreateCase ? 'Khởi tạo Hồ sơ' : 'Mở Kanban 7 bước'}
              </Link>
            </div>
          </section>

          {/* CHỨC NĂNG CẤP TÀI KHOẢN NHÂN SỰ CHO CHỦ DOANH NGHIỆP (GIÁM ĐỐC / PHÓ GIÁM ĐỐC / ROOT ADMIN) */}
          {canCreateOrgUsers && (
            <section className="vnsg-glass-card rounded-[24px] p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                    <UserPlus className="h-4 w-4 text-[#2f6fed]" />
                    Cấp Tài khoản Nhân sự Tổ chức
                  </h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Tạo User theo từng vai trò quy trình 7 bước &amp; gửi kèm Mã tổ chức{' '}
                    <strong className="font-mono text-[#2f6fed]">{user?.tenantCode}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStaffPanelOpen((v) => !v);
                    setStaffError(null);
                  }}
                  className="vnsg-cobalt-btn inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {staffPanelOpen ? 'Thu gọn' : 'Tạo nhân sự'}
                </button>
              </div>

              {staffPanelOpen && (
                <form
                  onSubmit={(e) => void handleCreateOrgStaff(e)}
                  className="mt-4 space-y-3 border-t border-slate-200/70 pt-4"
                >
                  {staffError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                      {staffError}
                    </div>
                  )}

                  {createdStaffHandoff && (
                    <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-xs text-emerald-950">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-extrabold text-emerald-800">
                          <CheckCircle2 className="h-4 w-4" />
                          Đã tạo tài khoản nhân sự thành công!
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyHandoffText()}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                        >
                          {copiedHandoff ? (
                            <>
                              <Check className="h-3 w-3" />
                              Đã chép
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Sao chép gửi nhân viên
                            </>
                          )}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-1 rounded-xl bg-white/90 p-2.5 font-mono text-[11px] text-slate-800">
                        <div>
                          Mã tổ chức:{' '}
                          <strong className="text-[#2f6fed]">{createdStaffHandoff.tenantCode}</strong>
                        </div>
                        <div>
                          Gmail: <strong>{createdStaffHandoff.email}</strong>
                        </div>
                        <div>
                          Mật khẩu: <strong>{createdStaffHandoff.password}</strong>
                        </div>
                        <div>
                          Vai trò: <strong>{createdStaffHandoff.roleLabel}</strong>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-700">Họ và tên *</label>
                      <input
                        required
                        minLength={2}
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder="Trần Minh Anh"
                        className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700">
                        Gmail nhân viên *
                      </label>
                      <input
                        type="email"
                        required
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        placeholder="nhanvien@gmail.com"
                        className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      Vai trò phân quyền triển khai quy trình *
                    </label>
                    <SearchableSelect
                      value={staffRole}
                      onChange={(val) => setStaffRole(val as VnsgOrgStaffCreatableRole)}
                      searchPlaceholder="Tìm nhanh vai trò nghiệp vụ..."
                      options={ORG_STAFF_ROLES.map((r) => ({
                        value: r.value,
                        label: r.label,
                        description: r.desc,
                      }))}
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700">
                      Mật khẩu khởi tạo (≥ 8 ký tự, Hoa/Thường/Số) *
                    </label>
                    <div className="relative mt-1">
                      <input
                        type={showStaffPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="VD: NhanVien@2026"
                        className="vnsg-glass-input w-full rounded-xl py-2 pl-3 pr-9 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowStaffPw((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label="Hiện hoặc ẩn mật khẩu nhân sự"
                      >
                        {showStaffPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Link
                      href="/certificates?tab=users"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2f6fed] hover:underline"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Quản lý toàn bộ nhân sự tổ chức ➔
                    </Link>
                    <button
                      type="submit"
                      disabled={staffBusy}
                      className="vnsg-cobalt-btn rounded-full px-4 py-2 text-xs font-bold disabled:opacity-60"
                    >
                      {staffBusy ? 'Đang tạo...' : 'Tạo User ngay'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {/* 5 Asset-Class Mini Selector Strip */}
          <section className="vnsg-glass-card rounded-[22px] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                5 Nhóm Tài sản chuẩn TT 2024
              </h2>
              {assetFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setAssetFilter('ALL')}
                  className="text-[11px] font-bold text-[#2f6fed] hover:underline"
                >
                  Xem tất cả
                </button>
              )}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {assetEntries.map((item) => {
                const selected = assetFilter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setAssetFilter(selected ? 'ALL' : item.key)}
                    className={`flex flex-col items-center rounded-2xl border p-2.5 text-center transition ${
                      selected
                        ? 'border-[#2f6fed] bg-blue-50/90 shadow-sm'
                        : 'border-white/90 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
                    <span className="mt-1.5 text-[11px] font-extrabold text-slate-900">
                      {item.short}
                    </span>
                    <span className="font-mono text-sm font-black text-[#2f6fed]">
                      {item.count}
                    </span>
                    <span className="text-[9px] font-semibold text-slate-400">{item.law}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* SLA & Hard-Gate Bottleneck Inbox */}
          <section className="vnsg-glass-card rounded-[24px] p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Hộp thư Điểm nghẽn SLA &amp; Pháp lý
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Hồ sơ thiếu tài liệu bắt buộc, chưa đủ 03 TSSS TT 31 hoặc sắp chạm ngưỡng SLA
                </p>
              </div>
              <span className="rounded-full bg-rose-50 px-2.5 py-1 font-mono text-xs font-extrabold text-rose-700">
                {summary?.bottlenecks.length ?? 0}
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {loading ? (
                <div className="h-24 animate-pulse rounded-2xl bg-white/70" />
              ) : (summary?.bottlenecks.length ?? 0) === 0 ? (
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 text-center text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="mx-auto mb-1.5 h-5 w-5 text-emerald-600" />
                  Tất cả hồ sơ đều đang đúng hạn SLA và không có điểm nghẽn pháp lý.
                </div>
              ) : (
                summary?.bottlenecks.map((b) => (
                  <Link
                    key={b.caseId}
                    href={`/cases/${b.caseId}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/90 bg-white/75 p-3 transition hover:border-[#2f6fed]/50 hover:bg-white"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#2f6fed]">
                          {b.caseCode}
                        </span>
                        <span
                          className={`h-2 w-2 rounded-full ${
                            b.slaState === 'BREACHED'
                              ? 'bg-rose-600'
                              : b.slaState === 'WARNING'
                                ? 'bg-amber-500'
                                : 'bg-blue-500'
                          }`}
                        />
                      </div>
                      <p className="truncate text-xs font-bold text-slate-900">{b.assetName}</p>
                      <p className="truncate text-[11px] text-rose-700">{b.reason}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                ))
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Link
                href="/cases"
                className="vnsg-glass-pill flex items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-bold text-slate-700 hover:text-[#2f6fed]"
              >
                <FileText className="h-4 w-4 text-emerald-600" />
                Kanban 7 Bước
              </Link>
              <Link
                href="/certificates"
                className="vnsg-glass-pill flex items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-bold text-slate-700 hover:text-[#2f6fed]"
              >
                <Award className="h-4 w-4 text-[#8c672b]" />
                Chứng thư WORM
              </Link>
            </div>
          </section>
        </div>

        {/* ================================================================
            RIGHT COLUMN (7 COLS) — 3 KPI CARDS + 2 CHARTS + ACTIONS + TABLE
            ================================================================ */}
        <div className="space-y-5 xl:col-span-7">
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="vnsg-glass-card rounded-[22px] p-5">
              <p className="text-xs font-semibold text-slate-500">Tổng hồ sơ thẩm định</p>
              <p className="mt-2 font-mono text-3xl font-black text-slate-900">
                {summary?.totalCases ?? 0}
              </p>
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-100/90 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                Đúng hạn: {summary?.slaBreakdown.onTrack ?? 0}
              </span>
            </div>

            <div className="vnsg-glass-card rounded-[22px] p-5">
              <p className="text-xs font-semibold text-slate-500">Tỷ lệ tuân thủ SLA</p>
              <p className="mt-2 font-mono text-3xl font-black text-slate-900">
                {summary?.slaComplianceRate ?? 100}%
              </p>
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                Cảnh báo: {summary?.slaBreakdown.warning ?? 0} • Quá hạn:{' '}
                {summary?.slaBreakdown.breached ?? 0}
              </span>
            </div>

            <div className="vnsg-glass-card flex items-center justify-between rounded-[22px] p-5">
              <div>
                <p className="text-xs font-semibold text-slate-500">Chứng thư WORM</p>
                <p className="mt-2 font-mono text-3xl font-black text-slate-900">
                  {summary?.certificatesCount ?? 0}
                </p>
                <span className="mt-1 inline-block text-[11px] font-bold text-[#8c672b]">
                  Lưu bất biến 10 năm
                </span>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white bg-white/90 font-mono text-base font-black text-[#2f6fed] shadow-sm">
                {summary?.myAssignedCount ?? 0}
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="vnsg-glass-card rounded-[24px] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Lưu lượng qua 7 Giai đoạn
                </h2>
                <span className="text-[11px] font-bold text-[#2f6fed]">Real-time</span>
              </div>
              <div className="mt-3">
                <svg viewBox="0 0 320 124" className="h-32 w-full overflow-visible">
                  <defs>
                    <linearGradient id="vnsgCurveGrad" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#60a5fa" />
                      <stop offset="50%" stopColor="#3b7bf8" />
                      <stop offset="100%" stopColor="#c8a263" />
                    </linearGradient>
                  </defs>
                  <line
                    x1="12"
                    y1="106"
                    x2="308"
                    y2="106"
                    stroke="rgba(148,163,184,0.28)"
                    strokeWidth="1"
                  />
                  <polyline
                    fill="none"
                    stroke="url(#vnsgCurveGrad)"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={splinePoints}
                  />
                  {stageValues.map((val, idx) => {
                    const x = 18 + idx * 46;
                    const y = 104 - Math.round((val / maxStageVal) * 76);
                    return (
                      <g key={VNSG_STAGE_ORDER[idx]}>
                        <circle
                          cx={x}
                          cy={y}
                          r="4.5"
                          fill="#ffffff"
                          stroke="#2f6fed"
                          strokeWidth="2.5"
                        />
                        <text
                          x={x}
                          y="121"
                          textAnchor="middle"
                          fontSize="9.5"
                          fill="#64748b"
                          fontWeight="700"
                        >
                          S{idx + 1}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            <div className="vnsg-glass-card rounded-[24px] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Cơ cấu 5 Nhóm Tài sản
                </h2>
                <span className="text-[11px] font-bold text-[#8c672b]">TT 32–42/2024</span>
              </div>
              <div className="mt-4 flex h-32 items-end justify-between gap-3 px-2 pt-3">
                {assetEntries.map((item) => {
                  const pct = Math.max(14, Math.round((item.count / maxAssetCount) * 100));
                  return (
                    <div key={item.key} className="flex flex-1 flex-col items-center gap-1.5">
                      <span className="font-mono text-[11px] font-extrabold text-slate-700">
                        {item.count}
                      </span>
                      <div className="flex h-20 w-full items-end rounded-xl bg-white/55 p-1">
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-lg bg-gradient-to-t ${item.bar} transition-all`}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-slate-500">{item.short}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="flex flex-wrap items-center gap-2.5">
            {canCreateCase && (
              <Link
                href="/cases?new=1"
                className="vnsg-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-[#2f6fed] hover:bg-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Tạo hồ sơ mới (Stage 1)
              </Link>
            )}
            <Link
              href="/comparables"
              className="vnsg-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-slate-700 hover:text-[#2f6fed]"
            >
              <MapPinned className="h-3.5 w-3.5 text-[#2f6fed]" />
              Kho TSSS &amp; GIS PostGIS
            </Link>
            <Link
              href="/certificates"
              className="vnsg-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-slate-700 hover:text-[#2f6fed]"
            >
              <Calculator className="h-3.5 w-3.5 text-[#8c672b]" />
              Thẻ TĐV &amp; Xung đột Lợi ích
            </Link>
            {cases[0] && (
              <Link
                href={`/survey/${cases[0].id}`}
                className="vnsg-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-slate-700 hover:text-[#2f6fed]"
              >
                <Smartphone className="h-3.5 w-3.5 text-emerald-600" />
                Khảo sát Hiện trường PWA
              </Link>
            )}
          </section>

          <section className="vnsg-glass-card rounded-[24px] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 rounded-full bg-white/75 p-1">
                {[
                  { id: 'ALL', label: `Tất cả (${cases.length})` },
                  { id: 'ON_TRACK', label: 'Đúng hạn' },
                  { id: 'WARNING', label: 'Cảnh báo SLA' },
                  { id: 'BREACHED', label: 'Quá hạn' },
                ].map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setSlaTab(tabItem.id as typeof slaTab)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                      slaTab === tabItem.id
                        ? 'vnsg-cobalt-btn'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-44">
                  <SearchableSelect
                    value={stageFilter}
                    onChange={setStageFilter}
                    options={[
                      { value: 'ALL', label: 'Tất cả 7 giai đoạn' },
                      ...VNSG_STAGE_ORDER.map((st) => ({ value: st, label: STAGE_SHORT[st] })),
                    ]}
                    searchPlaceholder="Tìm nhanh giai đoạn..."
                  />
                </div>
                <Link
                  href="/cases"
                  className="text-xs font-bold text-[#2f6fed] hover:underline"
                >
                  Xem toàn bộ Kanban →
                </Link>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              {loading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-14 animate-pulse rounded-2xl bg-white/75" />
                  ))}
                </div>
              ) : casesPagination.pageItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/50 p-8 text-center">
                  <Sparkles className="mx-auto mb-2 h-6 w-6 text-[#2f6fed]" />
                  <p className="text-sm font-bold text-slate-800">
                    Chưa có hồ sơ thẩm định nào trong bộ lọc hiện tại
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Khởi tạo ngay hồ sơ đầu tiên để kích hoạt Dynamic Checklist, Khảo sát PWA, Bảng
                    tính Decimal và Chứng thư QR.
                  </p>
                  {canCreateCase && (
                    <Link
                      href="/cases?new=1"
                      className="vnsg-cobalt-btn mt-4 inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold"
                    >
                      <Plus className="h-4 w-4" />
                      Tạo hồ sơ thẩm định đầu tiên
                    </Link>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {casesPagination.pageItems.map((c) => {
                    const meta = ASSET_META[c.assetClass] ?? ASSET_META.REAL_ESTATE;
                    const valueLabel = c.finalConcludedValueVnd
                      ? `${(Number(c.finalConcludedValueVnd) / 1_000_000_000).toFixed(2)} tỷ`
                      : 'Đang tính';
                    return (
                      <div
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/90 bg-white/75 px-4 py-3 transition hover:bg-white"
                      >
                        <div className="flex min-w-[200px] flex-1 items-center gap-3">
                          <span className={`h-3 w-3 shrink-0 rounded-full ${meta.dot}`} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-extrabold text-[#2f6fed]">
                                {c.caseCode}
                              </span>
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                {meta.short}
                              </span>
                              <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#2f6fed]">
                                {STAGE_SHORT[c.currentStage]}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs font-bold text-slate-900">
                              {c.assetName}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">{c.clientName}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 text-xs">
                          <div className="hidden text-right sm:block">
                            <p className="font-mono font-extrabold text-slate-900">{valueLabel}</p>
                            <p className="text-[10px] text-slate-500">
                              Checklist {c.mandatoryChecklistProgress} • TSSS{' '}
                              {c.verifiedComparablesCount}/3
                            </p>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                              c.slaState === 'BREACHED'
                                ? 'bg-rose-100 text-rose-700'
                                : c.slaState === 'WARNING'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-700'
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
                                ? 'Cảnh báo'
                                : 'Đúng hạn'}
                          </span>

                          <Link
                            href={`/cases/${c.id}`}
                            className="vnsg-cobalt-btn rounded-full px-4 py-1.5 text-xs font-bold"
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
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
