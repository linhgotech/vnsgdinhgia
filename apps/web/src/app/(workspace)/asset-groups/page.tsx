'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Layers,
  FolderPlus,
  Lock,
  ShieldCheck,
  Pencil,
  Trash2,
  Search,
  CheckCircle2,
  AlertTriangle,
  X,
  Crown,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import { ActionConfirmModal } from '@/components/ui/action-confirm-modal';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface AssetGroupRow {
  id: string;
  tenantId: string | null;
  code: string;
  shortCode: string;
  name: string;
  legalRef: string;
  description: string;
  defaultValuationMethod: string;
  colorHex: string;
  isSystemCore: boolean;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

const VALUATION_METHOD_OPTIONS = [
  { value: 'COMPARISON_RE_TT42', label: 'Phương pháp So sánh (TT 42/2024)' },
  { value: 'COST_REPLACEMENT_TT32', label: 'Phương pháp Chi phí thay thế (TT 32/2024)' },
  { value: 'DCF_NAV_ENTERPRISE_TT36', label: 'Phương pháp DCF / Tài sản DN (TT 36/2024)' },
  { value: 'ROYALTY_INTANGIBLE_TT37', label: 'Miễn tiền bản quyền — Royalty Relief (TT 37/2024)' },
];

const METHOD_LABEL_MAP: Record<string, string> = Object.fromEntries(
  VALUATION_METHOD_OPTIONS.map((o) => [o.value, o.label]),
);

export default function AssetGroupsPage() {
  const { user, isRootAdmin, isOrgOwner } = useRbac();
  const canCreateCustom = isRootAdmin || isOrgOwner || user?.role === 'QC_MANAGER';

  const [groups, setGroups] = useState<AssetGroupRow[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Form Modal State (Create or Edit)
  const [showModal, setShowModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState<AssetGroupRow | null>(null);
  const [code, setCode] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [name, setName] = useState('');
  const [legalRef, setLegalRef] = useState('Thông tư 30–42/2024/TT-BTC');
  const [description, setDescription] = useState('');
  const [defaultValuationMethod, setDefaultValuationMethod] = useState('COMPARISON_RE_TT42');
  const [colorHex, setColorHex] = useState('#2F6FED');
  const [isActive, setIsActive] = useState(true);

  const [deleteTarget, setDeleteTarget] = useState<AssetGroupRow | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [busyPercent, setBusyPercent] = useState(0);
  const [busyLabel, setBusyLabel] = useState('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function loadGroups() {
    setIsBusy(true);
    setBusyLabel('Đang đồng bộ danh mục Nhóm Tài sản...');
    setBusyPercent(45);
    try {
      const rows = await vnsgApiRequest<AssetGroupRow[]>('/asset-groups?includeInactive=true', {
        suppressGlobalProgress: true,
      });
      setGroups(rows);
      setBusyPercent(100);
    } catch (err) {
      setErrorMsg(
        err instanceof VnsgApiError ? err.message : 'Không thể tải danh mục Nhóm Tài sản.',
      );
    } finally {
      window.setTimeout(() => {
        setIsBusy(false);
        setBusyPercent(0);
      }, 240);
    }
  }

  useEffect(() => {
    if (!user) return;
    void loadGroups();
  }, [user]);

  const systemCoreGroups = useMemo(() => groups.filter((g) => g.isSystemCore), [groups]);

  const customOrgGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter((g) => {
      if (g.isSystemCore) return false;
      if (statusFilter === 'ACTIVE' && !g.isActive) return false;
      if (statusFilter === 'INACTIVE' && g.isActive) return false;
      const dayIso = g.updatedAt.slice(0, 10);
      if (fromDate && dayIso < fromDate) return false;
      if (toDate && dayIso > toDate) return false;
      if (q && !`${g.code} ${g.shortCode} ${g.name} ${g.legalRef} ${g.description}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [groups, searchQuery, statusFilter, fromDate, toDate]);

  const customPagination = usePaginatedList(customOrgGroups, 10);

  function openCreateModal() {
    setEditingGroup(null);
    setCode('');
    setShortCode('');
    setName('');
    setLegalRef('Thông tư 30–42/2024/TT-BTC');
    setDescription('');
    setDefaultValuationMethod('COMPARISON_RE_TT42');
    setColorHex('#2F6FED');
    setIsActive(true);
    setErrorMsg(null);
    setShowModal(true);
  }

  function openEditModal(group: AssetGroupRow) {
    setEditingGroup(group);
    setCode(group.code);
    setShortCode(group.shortCode);
    setName(group.name);
    setLegalRef(group.legalRef);
    setDescription(group.description);
    setDefaultValuationMethod(group.defaultValuationMethod);
    setColorHex(group.colorHex);
    setIsActive(group.isActive);
    setErrorMsg(null);
    setShowModal(true);
  }

  async function handleSubmitGroup(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsBusy(true);
    setBusyLabel(editingGroup ? 'Đang cập nhật Nhóm Tài sản...' : 'Đang tạo Nhóm Tài sản mới cho Tổ chức...');
    setBusyPercent(50);

    try {
      if (editingGroup) {
        const updated = await vnsgApiRequest<AssetGroupRow>(`/asset-groups/${editingGroup.id}`, {
          method: 'PATCH',
          suppressGlobalProgress: true,
          body: {
            shortCode: shortCode.trim().toUpperCase(),
            name: name.trim(),
            legalRef: legalRef.trim(),
            description: description.trim(),
            defaultValuationMethod,
            colorHex,
            isActive,
          },
        });
        setBusyPercent(100);
        setGroups((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
        setSuccessMsg(`Đã cập nhật nhóm tài sản "${updated.name}".`);
      } else {
        const cleanCode = code
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_]/g, '_');
        const created = await vnsgApiRequest<AssetGroupRow>('/asset-groups', {
          method: 'POST',
          suppressGlobalProgress: true,
          body: {
            code: cleanCode,
            shortCode: shortCode.trim().toUpperCase(),
            name: name.trim(),
            legalRef: legalRef.trim(),
            description: description.trim(),
            defaultValuationMethod,
            colorHex,
            sortOrder: 100 + customOrgGroups.length * 10,
          },
        });
        setBusyPercent(100);
        setGroups((prev) => [...prev, created]);
        setSuccessMsg(
          `Đã bổ sung nhóm tài sản riêng "${created.name}" (${created.code}) cho tổ chức. Bạn có thể chọn ngay nhóm này khi tạo Hồ sơ Stage 1 hoặc gắn Mẫu biểu.`,
        );
      }
      setShowModal(false);
    } catch (err) {
      setErrorMsg(
        err instanceof VnsgApiError
          ? err.message
          : 'Không thể lưu nhóm tài sản. Vui lòng kiểm tra mã nhóm (chữ IN HOA, không dấu) và thử lại.',
      );
    } finally {
      window.setTimeout(() => {
        setIsBusy(false);
        setBusyPercent(0);
      }, 300);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsBusy(true);
    setBusyLabel(`Đang xóa nhóm tài sản "${target.name}"...`);
    setBusyPercent(60);

    try {
      await vnsgApiRequest(`/asset-groups/${target.id}`, {
        method: 'DELETE',
        suppressGlobalProgress: true,
      });
      setBusyPercent(100);
      setGroups((prev) => prev.filter((row) => row.id !== target.id));
      setSuccessMsg(`Đã xóa nhóm tài sản "${target.name}" (${target.code}).`);
    } catch (err) {
      setErrorMsg(err instanceof VnsgApiError ? err.message : 'Không thể xóa nhóm tài sản.');
    } finally {
      window.setTimeout(() => {
        setIsBusy(false);
        setBusyPercent(0);
      }, 300);
    }
  }

  return (
    <AppShell
      requireAuth
      title="Quản lý Danh mục Nhóm Tài sản Thẩm định giá"
      subtitle="Quản trị 5 Nhóm Tài sản chuẩn Bộ Tài chính và bổ sung nhóm tài sản đặc thù phục vụ quy trình thẩm định giá"
      onGlobalSearch={setSearchQuery}
      headerAction={
        <div className="flex items-center gap-2">
          <IconRefreshButton
            onClick={() => void loadGroups()}
            loading={isBusy}
            title="Làm mới danh mục Nhóm Tài sản"
          />
          {canCreateCustom && (
            <button
              type="button"
              onClick={openCreateModal}
              className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
            >
              <FolderPlus className="h-4 w-4 stroke-[2.3]" />
              Thêm Nhóm Tài sản
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <SystemProgressBar visible={isBusy} progress={busyPercent} label={busyLabel} />

        {successMsg && (
          <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/95 px-4 py-3 text-xs font-bold text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* SECTION 1: 5 SYSTEM CORE ASSET GROUPS (ROOT_ADMIN PROTECTED)      */}
        {/* ================================================================= */}
        <section className="vnsg-glass-card rounded-[24px] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
                <ShieldCheck className="h-4 w-4 text-amber-600" />
                5 Nhóm Tài sản Chuẩn Hệ thống (Thông tư 30–42/2024/TT-BTC)
              </h2>
              <p className="text-[11px] text-slate-500">
                {isRootAdmin
                  ? 'Danh mục lõi toàn hệ thống theo chuẩn Bộ Tài chính (đang mở quyền quản trị tối cao).'
                  : 'Danh mục chuẩn Bộ Tài chính được bảo vệ mặc định toàn hệ thống.'}
              </p>
            </div>
            {isRootAdmin ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-extrabold text-amber-900">
                <Crown className="h-3.5 w-3.5" />
                Quyền Quản trị Lõi: Đã mở khóa sửa/xóa nhóm chuẩn
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600">
                <Lock className="h-3.5 w-3.5 text-amber-600" />
                Danh mục chuẩn Bộ Tài chính (Khóa bảo vệ)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
            {systemCoreGroups.map((g) => (
              <div
                key={g.id}
                className="flex flex-col justify-between rounded-2xl border border-white/90 bg-white/85 p-4 shadow-sm"
                style={{ borderTop: `4px solid ${g.colorHex}` }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-lg px-2 py-0.5 font-mono text-[11px] font-black text-white"
                      style={{ backgroundColor: g.colorHex }}
                    >
                      {g.shortCode}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                      <Lock className="h-2.5 w-2.5" /> CHUẨN LÕI
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-black text-slate-900">{g.name}</h3>
                  <p className="mt-0.5 font-mono text-[10px] font-bold text-[#2f6fed]">
                    {g.legalRef}
                  </p>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                    {g.description}
                  </p>
                </div>

                <div className="mt-3 border-t border-slate-100 pt-2.5">
                  <p className="text-[10px] font-semibold text-slate-500">
                    PP mặc định:{' '}
                    <span className="font-bold text-slate-700">
                      {METHOD_LABEL_MAP[g.defaultValuationMethod] ?? g.defaultValuationMethod}
                    </span>
                  </p>
                  {isRootAdmin ? (
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(g)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 py-1.5 text-[11px] font-bold text-[#1d4ed8] hover:bg-blue-100"
                      >
                        <Pencil className="h-3 w-3" /> Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(g)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 flex items-center gap-1 text-[10px] font-bold text-slate-400">
                      <Lock className="h-3 w-3" />
                      Khóa chống sửa/xóa
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================================= */}
        {/* SECTION 2: ORGANIZATION CUSTOM ASSET GROUPS                       */}
        {/* ================================================================= */}
        <section className="vnsg-glass-card rounded-[24px] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
                <Layers className="h-4 w-4 text-[#2f6fed]" />
                Nhóm Tài sản riêng của Tổ chức ({customOrgGroups.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Tổ chức tự do bổ sung nhóm tài sản đặc thù (VD: Dự án điện mặt trời, Tàu biển viễn dương, Hàng tồn kho nông sản, Quyền khai thác khoáng sản...).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-48">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm nhóm tài sản..."
                  className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                />
              </div>
              <div className="w-40">
                <SearchableSelect
                  value={statusFilter}
                  onChange={setStatusFilter}
                  searchPlaceholder="Trạng thái..."
                  options={[
                    { value: 'ALL', label: 'Mọi trạng thái' },
                    { value: 'ACTIVE', label: 'Đang hoạt động' },
                    { value: 'INACTIVE', label: 'Đã tạm ẩn' },
                  ]}
                />
              </div>
              <div className="w-36">
                <GlassDatePicker
                  value={fromDate}
                  onChange={setFromDate}
                  allowClear
                  placeholder="Từ ngày"
                  maxDate={toDate || undefined}
                />
              </div>
              <div className="w-36">
                <GlassDatePicker
                  value={toDate}
                  onChange={setToDate}
                  allowClear
                  placeholder="Đến ngày"
                  minDate={fromDate || undefined}
                />
              </div>
            </div>
          </div>

          {customPagination.pageItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center">
              <Layers className="mx-auto mb-2 h-7 w-7 text-slate-400" />
              <p className="text-xs font-bold text-slate-700">
                Tổ chức chưa tạo thêm Nhóm Tài sản riêng nào.
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Bấm &quot;Thêm Nhóm Tài sản&quot; để bổ sung nhóm chuyên biệt phục vụ quy trình thẩm định của tổ chức bạn.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {customPagination.pageItems.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/90 bg-white/85 p-4"
                >
                  <div className="min-w-[240px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-lg px-2 py-0.5 font-mono text-[10px] font-black text-white"
                        style={{ backgroundColor: g.colorHex }}
                      >
                        {g.shortCode}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-slate-500">
                        {g.code}
                      </span>
                      <h3 className="text-xs font-black text-slate-900">{g.name}</h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          g.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {g.isActive ? 'Đang dùng' : 'Tạm ẩn'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">{g.description}</p>
                    <p className="mt-1 text-[10px] font-semibold text-slate-500">
                      Căn cứ: <span className="text-[#2f6fed]">{g.legalRef}</span> • PP mặc định:{' '}
                      <span>{METHOD_LABEL_MAP[g.defaultValuationMethod] ?? g.defaultValuationMethod}</span>
                    </p>
                  </div>

                  {canCreateCustom && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(g)}
                        className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-bold text-[#1d4ed8] hover:bg-blue-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(g)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <DataTablePagination
            totalItems={customPagination.totalItems}
            page={customPagination.page}
            pageSize={customPagination.pageSize}
            onPageChange={customPagination.setPage}
            onPageSizeChange={customPagination.setPageSize}
          />
        </section>
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
          <div className="vnsg-glass-shell max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-[28px] p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200/70 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {editingGroup
                    ? `Chỉnh sửa Nhóm Tài sản (${editingGroup.code})`
                    : 'Thêm Nhóm Tài sản Mới'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Nhóm mới tự động xuất hiện khi Khởi tạo Hồ sơ Stage 1, gắn Mẫu biểu và lọc Bản đồ GIS.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-xl bg-white/80 p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitGroup(e)} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Mã nhóm (IN HOA, không dấu) *
                  </label>
                  <input
                    required
                    disabled={Boolean(editingGroup)}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="VD: SOLAR_PLANT"
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Ký hiệu viết tắt *
                  </label>
                  <input
                    required
                    value={shortCode}
                    onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                    placeholder="VD: ĐMT"
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Tên Nhóm Tài sản *
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Dự án Điện mặt trời & Năng lượng tái tạo"
                  className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Căn cứ pháp lý / Chuẩn mực
                  </label>
                  <input
                    required
                    value={legalRef}
                    onChange={(e) => setLegalRef(e.target.value)}
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Màu nhận diện thẻ
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={colorHex}
                      onChange={(e) => setColorHex(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300"
                    />
                    <input
                      value={colorHex}
                      onChange={(e) => setColorHex(e.target.value)}
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Phương pháp Tính giá Decimal mặc định *
                </label>
                <SearchableSelect
                  value={defaultValuationMethod}
                  onChange={setDefaultValuationMethod}
                  searchPlaceholder="Tìm nhanh phương pháp..."
                  options={VALUATION_METHOD_OPTIONS}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Mô tả phạm vi áp dụng *
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mô tả chi tiết loại tài sản, đặc thù hồ sơ pháp lý và chứng từ cần thiết..."
                  className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              {editingGroup && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 accent-[#2f6fed]"
                  />
                  Đang kích hoạt cho tạo Hồ sơ mới
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="vnsg-glass-pill rounded-xl px-4 py-2 text-xs font-bold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="vnsg-cobalt-btn rounded-xl px-5 py-2 text-xs font-extrabold disabled:opacity-60"
                >
                  {editingGroup ? 'Lưu thay đổi' : 'Tạo Nhóm Tài sản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal with Reason Textarea */}
      <ActionConfirmModal
        open={Boolean(deleteTarget)}
        config={
          deleteTarget
            ? {
                title: `Xác nhận xóa Nhóm Tài sản ${deleteTarget.code}?`,
                description: deleteTarget.isSystemCore
                  ? `Cảnh báo: "${deleteTarget.name}" là 1 trong 5 Nhóm Tài sản chuẩn pháp lý hệ thống!`
                  : `Bạn có chắc chắn muốn xóa nhóm tài sản "${deleteTarget.name}" (${deleteTarget.code}) khỏi danh mục tổ chức?`,
                confirmLabel: 'Xác nhận xóa',
                tone: 'reject',
                reasonLabel: 'Nguyên do xóa Nhóm Tài sản (nếu có)',
                requireReason: Boolean(deleteTarget.isSystemCore),
                minReasonLength: deleteTarget.isSystemCore ? 5 : 0,
              }
            : null
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          await handleConfirmDelete();
        }}
      />
    </AppShell>
  );
}
