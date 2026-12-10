'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { VnsgOrgStaffCreatableRole } from '@valuos/shared-types';
import {
  Users,
  UserPlus,
  Search,
  Eye,
  EyeOff,
  Copy,
  Check,
  Lock,
  Unlock,
  ShieldAlert,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ActionConfirmModal, type ActionConfirmConfig } from '@/components/ui/action-confirm-modal';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface OrgStaffRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

const ORG_STAFF_ROLES: Array<{ value: VnsgOrgStaffCreatableRole; label: string; desc: string }> = [
  { value: 'DEPUTY_DIRECTOR', label: 'Phó Giám đốc Doanh nghiệp TĐG', desc: 'Điều hành hồ sơ, phê duyệt & ký số Chứng thư' },
  { value: 'LICENSED_APPRAISER', label: 'Thẩm định viên về giá (Có thẻ BTC)', desc: 'Chốt giá Decimal & đồng ký Chứng thư NĐ 78' },
  { value: 'QC_MANAGER', label: 'Trưởng phòng QA/QC', desc: 'Soát xét Tầng 2 độc lập & kiểm tra sai số TSSS' },
  { value: 'APPRAISER_STAFF', label: 'Chuyên viên Thẩm định & Khảo sát', desc: 'Checklist OCR, Khảo sát PWA, GIS & Bảng tính' },
  { value: 'CS_ADMIN', label: 'Điều phối & Tiếp nhận Hồ sơ (CS)', desc: 'Khởi tạo hồ sơ Stage 1 & kiểm tra XĐLI' },
  { value: 'CLIENT_BANK', label: 'Đối tác Ngân hàng / Khách hàng', desc: 'Gửi yêu cầu thẩm định & nhận Chứng thư QR' },
];

const ROLE_LABEL_MAP: Record<string, string> = {
  DIRECTOR: 'Giám đốc Doanh nghiệp TĐG',
  ...Object.fromEntries(ORG_STAFF_ROLES.map((r) => [r.value, r.label])),
};

export default function OrganizationStaffPage() {
  const { user, isOrgOwner, isPlatformAdmin } = useRbac();
  const canManage = Boolean(user && !isPlatformAdmin && isOrgOwner);

  const [staff, setStaff] = useState<OrgStaffRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  // Create Form State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [role, setRole] = useState<VnsgOrgStaffCreatableRole>('APPRAISER_STAFF');
  const [submitting, setSubmitting] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Confirm Modal (for disabling staff with reason)
  const [confirmState, setConfirmState] = useState<{
    target: OrgStaffRow;
    nextActive: boolean;
    config: ActionConfirmConfig;
  } | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadStaff = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    setProgress(40);
    try {
      const rows = await vnsgApiRequest<OrgStaffRow[]>('/governance/users', {
        suppressGlobalProgress: true,
      });
      setStaff(rows);
      setProgress(100);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể tải danh sách nhân sự tổ chức.',
      });
    } finally {
      window.setTimeout(() => {
        setLoading(false);
        setProgress(0);
      }, 240);
    }
  }, [canManage]);

  useEffect(() => {
    if (canManage) void loadStaff();
  }, [canManage, loadStaff]);

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);
    setProgress(55);
    try {
      const created = await vnsgApiRequest<OrgStaffRow>('/governance/users', {
        method: 'POST',
        suppressGlobalProgress: true,
        body: {
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          role,
        },
      });
      setProgress(100);
      setStaff((prev) => [...prev, created]);
      setFullName('');
      setEmail('');
      setPassword('');
      setBanner({
        type: 'success',
        text: `Đã cấp tài khoản nhân sự "${created.fullName}" (${created.email}) thuộc tổ chức ${user?.tenantName}. Nhân sự có thể đăng nhập trực tiếp bằng Gmail & mật khẩu vừa tạo.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể tạo tài khoản nhân sự.',
      });
    } finally {
      setSubmitting(false);
      window.setTimeout(() => setProgress(0), 250);
    }
  }

  async function handleConfirmStatusChange() {
    if (!confirmState) return;
    const { target, nextActive } = confirmState;
    setBanner(null);
    setSubmitting(true);
    try {
      const updated = await vnsgApiRequest<OrgStaffRow>(`/governance/users/${target.id}`, {
        method: 'PATCH',
        suppressGlobalProgress: true,
        body: { isActive: nextActive },
      });
      setStaff((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
      setConfirmState(null);
      setBanner({
        type: 'success',
        text: nextActive
          ? `Đã kích hoạt lại tài khoản "${target.fullName}".`
          : `Đã vô hiệu hóa tài khoản "${target.fullName}" khỏi tổ chức.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể cập nhật trạng thái nhân sự.',
      });
      setConfirmState(null);
    } finally {
      setSubmitting(false);
    }
  }

  function handleCopyOrgCode() {
    if (!user?.tenantCode) return;
    void navigator.clipboard?.writeText(user.tenantCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  }

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return staff.filter((s) => {
      if (roleFilter !== 'ALL' && s.role !== roleFilter) return false;
      const dayIso = s.createdAt.slice(0, 10);
      if (fromDate && dayIso < fromDate) return false;
      if (toDate && dayIso > toDate) return false;
      if (q && !`${s.fullName} ${s.email} ${ROLE_LABEL_MAP[s.role] ?? s.role}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [staff, searchQuery, roleFilter, fromDate, toDate]);

  const pagination = usePaginatedList(filteredStaff, 10);

  if (!canManage) {
    return (
      <AppShell requireAuth title="Nhân sự Tổ chức">
        <div className="vnsg-glass-card rounded-[24px] p-8 text-center">
          <ShieldAlert className="mx-auto mb-2 h-8 w-8 text-rose-500" />
          <p className="text-sm font-black text-slate-900">
            Chức năng chỉ dành cho Giám đốc và Phó Giám đốc Doanh nghiệp Thẩm định giá.
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      requireAuth
      title="Nhân sự Tổ chức"
      subtitle="Cấp tài khoản nhân sự theo từng vai trò trong quy trình thẩm định giá 7 bước và quản lý trạng thái hoạt động"
      headerAction={
        <IconRefreshButton
          onClick={() => void loadStaff()}
          loading={loading}
          title="Làm mới danh sách nhân sự"
        />
      }
    >
      <div className="space-y-5">
        <SystemProgressBar
          visible={loading || submitting}
          progress={progress || 55}
          label={submitting ? 'Đang xử lý thông tin tài khoản nhân sự...' : 'Đang đồng bộ danh sách nhân sự tổ chức...'}
        />

        {banner && (
          <div
            className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-bold ${
              banner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {banner.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Thông tin Tổ chức & Mã tổ chức */}
        <div className="vnsg-glass-card flex flex-wrap items-center justify-between gap-3 rounded-[24px] p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-[#2f6fed]">
              <Building2 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-black text-slate-900">{user?.tenantName}</p>
              <p className="font-mono text-[11px] text-slate-500">
                MST: {user?.tenantTaxCode || '—'} • Mã tổ chức:{' '}
                <strong className="text-[#1d4ed8]">{user?.tenantCode}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyOrgCode}
            className="vnsg-glass-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold text-[#1d4ed8]"
          >
            {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedCode ? 'Đã sao chép Mã tổ chức' : 'Sao chép Mã tổ chức'}
          </button>
        </div>

        {/* Form Cấp Tài khoản Nhân sự Tổ chức */}
        <form
          onSubmit={(e) => void handleCreateStaff(e)}
          className="vnsg-glass-card space-y-4 rounded-[24px] p-5"
        >
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <UserPlus className="h-4 w-4 text-[#2f6fed]" />
              Cấp Tài khoản Nhân sự Mới cho Tổ chức
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Nhân sự mới được cô lập dữ liệu hoàn toàn trong tổ chức của bạn và tự động điều phối đúng giao diện phân quyền khi đăng nhập.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Họ và tên <span className="text-rose-700">*</span>
              </label>
              <input
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: Nguyễn Văn Minh"
                className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Gmail đăng nhập <span className="text-rose-700">*</span>
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nhanvien@gmail.com"
                className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Mật khẩu khởi tạo <span className="text-rose-700">*</span>
              </label>
              <div className="relative">
                <input
                  required
                  minLength={8}
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 8 ký tự (Hoa, thường, số)"
                  className="vnsg-glass-input w-full rounded-xl py-2 pl-3 pr-9 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Ẩn/hiện mật khẩu"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Vai trò phân quyền <span className="text-rose-700">*</span>
              </label>
              <SearchableSelect
                value={role}
                onChange={(v) => setRole(v as VnsgOrgStaffCreatableRole)}
                searchPlaceholder="Tìm nhanh vai trò..."
                options={ORG_STAFF_ROLES.map((r) => ({
                  value: r.value,
                  label: r.label,
                  description: r.desc,
                }))}
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-extrabold disabled:opacity-60"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Tạo tài khoản nhân sự
            </button>
          </div>
        </form>

        {/* Danh sách nhân sự có lọc tên, vai trò, từ ngày đến ngày & phân trang */}
        <div className="vnsg-glass-card rounded-[24px] p-5">
          <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo họ tên, Gmail nhân sự..."
                  className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
            <div>
              <SearchableSelect
                value={roleFilter}
                onChange={setRoleFilter}
                searchPlaceholder="Tìm vai trò..."
                options={[
                  { value: 'ALL', label: 'Tất cả vai trò' },
                  { value: 'DIRECTOR', label: 'Giám đốc Doanh nghiệp TĐG' },
                  ...ORG_STAFF_ROLES.map((r) => ({ value: r.value, label: r.label })),
                ]}
              />
            </div>
            <div>
              <GlassDatePicker
                value={fromDate}
                onChange={setFromDate}
                allowClear
                placeholder="Từ ngày tạo"
                maxDate={toDate || undefined}
              />
            </div>
            <div>
              <GlassDatePicker
                value={toDate}
                onChange={setToDate}
                allowClear
                placeholder="Đến ngày tạo"
                minDate={fromDate || undefined}
              />
            </div>
          </div>

          <div className="mb-2 flex items-center justify-between text-xs font-extrabold text-slate-900">
            <span className="flex items-center gap-1.5">
              <Users className="h-4 w-4 text-[#2f6fed]" />
              Danh sách Nhân sự Tổ chức ({filteredStaff.length})
            </span>
          </div>

          {pagination.pageItems.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Chưa có nhân sự nào khớp bộ lọc.
            </p>
          ) : (
            <div className="space-y-2">
              {pagination.pageItems.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/90 bg-white/85 p-3.5 text-xs"
                >
                  <div className="min-w-[220px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-extrabold text-slate-900">{member.fullName}</p>
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-[#1d4ed8]">
                        {ROLE_LABEL_MAP[member.role] ?? member.role}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          member.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {member.isActive ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {member.email} • Tạo ngày:{' '}
                      {new Date(member.createdAt).toLocaleDateString('vi-VN')}
                      {member.lastLoginAt
                        ? ` • Đăng nhập cuối: ${new Date(member.lastLoginAt).toLocaleString('vi-VN')}`
                        : ''}
                    </p>
                  </div>

                  {member.id !== user?.id && member.isActive && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          target: member,
                          nextActive: false,
                          config: {
                            title: 'Xác nhận vô hiệu hóa tài khoản nhân sự?',
                            description: `Tài khoản "${member.fullName}" (${member.email}) sẽ ngay lập tức bị thu hồi phiên đăng nhập khỏi tổ chức.`,
                            confirmLabel: 'Xác nhận vô hiệu hóa',
                            tone: 'reject',
                            reasonLabel: 'Nguyên do vô hiệu hóa',
                            reasonPlaceholder: 'VD: Nhân sự nghỉ việc / Chuyển công tác...',
                            requireReason: true,
                            minReasonLength: 5,
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Vô hiệu hóa
                    </button>
                  )}

                  {member.id !== user?.id && !member.isActive && (
                    <span className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-500">
                      <Unlock className="h-3.5 w-3.5" />
                      Đã ngừng truy cập
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <DataTablePagination
            totalItems={pagination.totalItems}
            page={pagination.page}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>
      </div>

      <ActionConfirmModal
        open={Boolean(confirmState)}
        config={confirmState?.config ?? null}
        busy={submitting}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => handleConfirmStatusChange()}
      />
    </AppShell>
  );
}
