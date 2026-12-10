'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { VnsgModuleCategory } from '@valuos/shared-types';
import {
  Crown,
  Boxes,
  ScrollText,
  Layers,
  Plus,
  Pencil,
  Trash2,
  Power,
  ShieldAlert,
  Search,
  Activity,
  Database,
  Cpu,
  Radio,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { SystemArchitecturePanel } from '@/components/root-admin/system-architecture-panel';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import {
  ActionConfirmModal,
  type ActionConfirmConfig,
} from '@/components/ui/action-confirm-modal';
import {
  DataTablePagination,
  usePaginatedList,
  type VnsgPageSize,
} from '@/components/ui/data-table-pagination';
import { useRbac } from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface SystemModuleRow {
  id: string;
  moduleCode: string;
  moduleName: string;
  category: VnsgModuleCategory;
  routePath: string;
  description: string;
  isEnabled: boolean;
  isCore: boolean;
  sortOrder: number;
  updatedAt: string;
}

interface AuditLogRow {
  id: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  sequenceNo: number;
  entityType: string;
  entityId: string;
  action: string;
  logScope: 'USER' | 'ORGANIZATION' | 'SYSTEM';
  actorUserId: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  payloadJson: Record<string, unknown>;
  recordHash: string;
  createdAt: string;
}

interface SystemHealthMetrics {
  dbStatus: string;
  uptimeSeconds: number;
  memoryRssMb: number;
  activeModulesCount: number;
  totalModulesCount: number;
  auditEvents24h: number;
  securityEvents24h: number;
  activeSessionsCount: number;
}

interface AuditLogResponse {
  items: AuditLogRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableEntityTypes: string[];
  availableActions: string[];
  availableTenants: Array<{ id: string; code: string; legalName: string }>;
  availableUsers: Array<{ id: string; fullName: string; email: string; role: string }>;
  systemHealth?: SystemHealthMetrics;
}

const MODULE_CATEGORIES: Array<{ value: VnsgModuleCategory; label: string }> = [
  { value: 'CORE_VALUATION', label: 'Nghiệp vụ Thẩm định Lõi' },
  { value: 'GOVERNANCE', label: 'Pháp chế, Chứng thư & Quản trị' },
  { value: 'PUBLIC_PORTAL', label: 'Cổng Công khai & Tra cứu' },
  { value: 'SECURITY', label: 'Bảo mật & Kiểm toán VNSG-Shield' },
  { value: 'INTEGRATION', label: 'Tích hợp Ngân hàng & API' },
];

const AUDIT_ENTITY_PRESETS = [
  { value: 'ORGANIZATION', label: 'Tổ chức / Doanh nghiệp (ORGANIZATION)' },
  { value: 'USER', label: 'Tài khoản Người dùng (USER)' },
  { value: 'VALUATION_CASE', label: 'Hồ sơ Thẩm định (VALUATION_CASE)' },
  { value: 'CERTIFICATE', label: 'Chứng thư Thẩm định (CERTIFICATE)' },
  { value: 'SYSTEM_GOVERNANCE', label: 'Quản trị Hệ thống (SYSTEM_GOVERNANCE)' },
  { value: 'SYSTEM_MODULE', label: 'Phân hệ Nghiệp vụ (SYSTEM_MODULE)' },
  { value: 'SECURITY_POLICY', label: 'Chính sách Bảo mật (SECURITY_POLICY)' },
];

const LOG_SCOPE_OPTIONS = [
  { value: 'USER', label: 'Log Người dùng Hệ thống (USER)' },
  { value: 'ORGANIZATION', label: 'Log Tổ chức & Hồ sơ (ORGANIZATION)' },
  { value: 'SYSTEM', label: 'Log Quản trị Hệ thống (SYSTEM)' },
];

export default function RootAdminConsolePage() {
  const { user, isRootAdmin } = useRbac();
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [tab, setTab] = useState<'modules' | 'audit' | 'architecture'>('audit');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingModConfirm, setPendingModConfirm] = useState<{
    kind: 'TOGGLE' | 'DELETE';
    mod: SystemModuleRow;
    config: ActionConfirmConfig;
  } | null>(null);

  // ============================================================================
  // TAB 1: SYSTEM MODULES CRUD (ADD / EDIT / DISABLE / DELETE)
  // ============================================================================
  const [modules, setModules] = useState<SystemModuleRow[]>([]);
  const [modSearch, setModSearch] = useState('');
  const [modCategoryFilter, setModCategoryFilter] = useState('ALL');
  const [modStatusFilter, setModStatusFilter] = useState('ALL');
  const [modFromDate, setModFromDate] = useState('');
  const [modToDate, setModToDate] = useState('');
  const [editingModId, setEditingModId] = useState<string | null>(null);
  const [modCode, setModCode] = useState('');
  const [modName, setModName] = useState('');
  const [modCategory, setModCategory] = useState<VnsgModuleCategory>('CORE_VALUATION');
  const [modRoute, setModRoute] = useState('/cases');
  const [modDesc, setModDesc] = useState('');
  const [modSort, setModSort] = useState('90');
  const [modBusy, setModBusy] = useState(false);

  // ============================================================================
  // TAB 2: AUDIT LOG (SYSTEM USERS & ORGANIZATIONS + MANUAL AUDIT RECORD FORM)
  // ============================================================================
  const [auditData, setAuditData] = useState<AuditLogResponse>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
    totalPages: 1,
    availableEntityTypes: [],
    availableActions: [],
    availableTenants: [],
    availableUsers: [],
  });
  const [auditScopeFilter, setAuditScopeFilter] = useState<'ALL' | 'USER' | 'ORGANIZATION' | 'SYSTEM'>('ALL');
  const [auditTenantFilter, setAuditTenantFilter] = useState('ALL');
  const [auditActorFilter, setAuditActorFilter] = useState('ALL');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditEntityFilter, setAuditEntityFilter] = useState('ALL');
  const [auditActionFilter, setAuditActionFilter] = useState('ALL');
  const [auditFromDate, setAuditFromDate] = useState('');
  const [auditToDate, setAuditToDate] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState<VnsgPageSize>(10);

  // Manual Audit Entry Form
  const [manualLogScope, setManualLogScope] = useState<'USER' | 'ORGANIZATION' | 'SYSTEM'>('ORGANIZATION');
  const [manualTargetTenantId, setManualTargetTenantId] = useState('SELF');
  const [manualEntityType, setManualEntityType] = useState('ORGANIZATION');
  const [manualEntityId, setManualEntityId] = useState('ROOT-AUDIT');
  const [manualAction, setManualAction] = useState('ROOT_AUDIT_REVIEW');
  const [manualSummary, setManualSummary] = useState('');
  const [auditBusy, setAuditBusy] = useState(false);

  const loadModules = useCallback(async () => {
    if (!isRootAdmin) return;
    try {
      const rows = await vnsgApiRequest<SystemModuleRow[]>('/root-admin/modules');
      setModules(rows);
    } catch {
      setModules([]);
    }
  }, [isRootAdmin]);

  const loadAuditLogs = useCallback(
    async (showBar = false) => {
      if (!isRootAdmin) return;
      if (showBar) setRefreshing(true);
      const qs = new URLSearchParams({
        page: String(auditPage),
        pageSize: String(auditPageSize),
        ...(auditScopeFilter !== 'ALL' ? { logScope: auditScopeFilter } : {}),
        ...(auditTenantFilter !== 'ALL' ? { tenantId: auditTenantFilter } : {}),
        ...(auditActorFilter !== 'ALL' ? { actorUserId: auditActorFilter } : {}),
        ...(auditSearch.trim() ? { search: auditSearch.trim() } : {}),
        ...(auditEntityFilter !== 'ALL' ? { entityType: auditEntityFilter } : {}),
        ...(auditActionFilter !== 'ALL' ? { action: auditActionFilter } : {}),
        ...(auditFromDate ? { fromDate: auditFromDate } : {}),
        ...(auditToDate ? { toDate: auditToDate } : {}),
      });
      try {
        const res = await vnsgApiRequest<AuditLogResponse>(`/root-admin/audit-logs?${qs.toString()}`, {
          suppressGlobalProgress: true,
        });
        setAuditData(res);
      } catch {
        // ignore transient error
      } finally {
        setRefreshing(false);
      }
    },
    [
      isRootAdmin,
      auditPage,
      auditPageSize,
      auditScopeFilter,
      auditTenantFilter,
      auditActorFilter,
      auditSearch,
      auditEntityFilter,
      auditActionFilter,
      auditFromDate,
      auditToDate,
    ],
  );

  useEffect(() => {
    if (!user || !isRootAdmin) return;
    void loadModules();
    void loadAuditLogs();
  }, [user, isRootAdmin, loadModules, loadAuditLogs]);

  const filteredModules = useMemo(() => {
    const q = modSearch.trim().toLowerCase();
    return modules.filter((m) => {
      if (modCategoryFilter !== 'ALL' && m.category !== modCategoryFilter) return false;
      if (modStatusFilter === 'ENABLED' && !m.isEnabled) return false;
      if (modStatusFilter === 'DISABLED' && m.isEnabled) return false;
      const day = m.updatedAt.slice(0, 10);
      if (modFromDate && day < modFromDate) return false;
      if (modToDate && day > modToDate) return false;
      if (q && !`${m.moduleCode} ${m.moduleName} ${m.routePath} ${m.description}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [modules, modSearch, modCategoryFilter, modStatusFilter, modFromDate, modToDate]);

  const modPagination = usePaginatedList(filteredModules, 10);

  function resetModForm() {
    setEditingModId(null);
    setModCode('');
    setModName('');
    setModCategory('CORE_VALUATION');
    setModRoute('/cases');
    setModDesc('');
    setModSort('90');
  }

  function startEditModule(mod: SystemModuleRow) {
    setEditingModId(mod.id);
    setModCode(mod.moduleCode);
    setModName(mod.moduleName);
    setModCategory(mod.category);
    setModRoute(mod.routePath);
    setModDesc(mod.description);
    setModSort(String(mod.sortOrder));
    setBanner(null);
  }

  async function handleSubmitModule(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setModBusy(true);
    try {
      if (editingModId) {
        await vnsgApiRequest(`/root-admin/modules/${editingModId}`, {
          method: 'PATCH',
          body: {
            moduleName: modName.trim(),
            category: modCategory,
            routePath: modRoute.trim(),
            description: modDesc.trim(),
            sortOrder: Number(modSort) || 50,
          },
        });
        setBanner({ type: 'success', text: `Đã cập nhật phân hệ "${modName.trim()}" thành công!` });
      } else {
        await vnsgApiRequest('/root-admin/modules', {
          method: 'POST',
          body: {
            moduleCode: modCode.trim().toUpperCase(),
            moduleName: modName.trim(),
            category: modCategory,
            routePath: modRoute.trim(),
            description: modDesc.trim(),
            isEnabled: true,
            isCore: false,
            sortOrder: Number(modSort) || 90,
          },
        });
        setBanner({ type: 'success', text: `Đã thêm mới phân hệ "${modName.trim()}" vào hệ thống!` });
      }
      resetModForm();
      await loadModules();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Thao tác phân hệ thất bại.',
      });
    } finally {
      setModBusy(false);
    }
  }

  async function handleToggleModule(mod: SystemModuleRow) {
    setBanner(null);
    try {
      await vnsgApiRequest(`/root-admin/modules/${mod.id}`, {
        method: 'PATCH',
        body: { isEnabled: !mod.isEnabled },
      });
      setBanner({
        type: 'success',
        text: mod.isEnabled
          ? `Đã vô hiệu hóa phân hệ "${mod.moduleName}" trên toàn hệ thống.`
          : `Đã kích hoạt lại phân hệ "${mod.moduleName}".`,
      });
      await loadModules();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể đổi trạng thái phân hệ.',
      });
    }
  }

  async function handleDeleteModule(mod: SystemModuleRow) {
    setBanner(null);
    try {
      await vnsgApiRequest(`/root-admin/modules/${mod.id}`, { method: 'DELETE' });
      setBanner({ type: 'success', text: `Đã xóa phân hệ "${mod.moduleName}" (${mod.moduleCode}).` });
      if (editingModId === mod.id) resetModForm();
      await loadModules();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể xóa phân hệ.',
      });
    }
  }

  async function handleRecordManualAudit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    setAuditBusy(true);
    try {
      await vnsgApiRequest('/root-admin/audit-logs', {
        method: 'POST',
        body: {
          ...(manualTargetTenantId !== 'SELF' ? { targetTenantId: manualTargetTenantId } : {}),
          logScope: manualLogScope,
          entityType: manualEntityType,
          entityId: manualEntityId.trim() || 'ROOT-AUDIT',
          action: manualAction.trim().toUpperCase(),
          summary: manualSummary.trim(),
        },
      });
      setManualSummary('');
      setBanner({
        type: 'success',
        text: 'Đã ghi nhận bản ghi nhật ký kiểm toán bất biến SHA-256 cho Người dùng / Tổ chức thành công!',
      });
      setAuditPage(1);
      await loadAuditLogs();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể ghi nhận nhật ký.',
      });
    } finally {
      setAuditBusy(false);
    }
  }

  return (
    <AppShell
      requireAuth
      title={isRootAdmin ? 'Quản trị Log Hệ thống, Sức khỏe & Phân hệ' : 'Không có quyền truy cập'}
      subtitle={
        isRootAdmin
          ? 'Giám sát sức khỏe hệ thống thực tế • Nhật ký Hệ thống SHA-256 toàn phần • Quản trị phân hệ nghiệp vụ'
          : 'Phạm vi truy cập bị hạn chế.'
      }
      headerAction={
        isRootAdmin ? (
          <IconRefreshButton
            loading={refreshing}
            title="Làm mới nhật ký hệ thống & sức khỏe máy chủ"
            onClick={() => {
              void loadModules();
              void loadAuditLogs(true);
            }}
          />
        ) : undefined
      }
    >
      {!isRootAdmin ? (
        <div className="vnsg-glass-card mx-auto max-w-xl rounded-[28px] p-10 text-center">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-rose-600" />
          <h2 className="text-lg font-black text-slate-900">Không có quyền truy cập phân hệ này</h2>
          <p className="mt-2 text-xs text-slate-600">
            Tài khoản hiện tại không được phân quyền truy cập tài nguyên hệ thống lõi này.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <SystemProgressBar
            visible={refreshing}
            label="Đang đồng bộ Log Hệ thống SHA-256 và chỉ số sức khỏe máy chủ..."
          />

          {/* Real-time System Health Strip */}
          {auditData.systemHealth && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="vnsg-glass-card rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                  <Database className="h-3.5 w-3.5" /> Trạng thái CSDL &amp; API
                </p>
                <p className="mt-1 font-mono text-lg font-black text-emerald-700">
                  {auditData.systemHealth.dbStatus}
                </p>
                <p className="text-[10px] font-semibold text-emerald-900/75">
                  Uptime: {Math.floor(auditData.systemHealth.uptimeSeconds / 3600)}h{' '}
                  {Math.floor((auditData.systemHealth.uptimeSeconds % 3600) / 60)}m
                </p>
              </div>
              <div className="vnsg-glass-card rounded-2xl p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <Cpu className="h-3.5 w-3.5 text-[#2f6fed]" /> Bộ nhớ tiến trình API
                </p>
                <p className="mt-1 font-mono text-lg font-black text-slate-900">
                  {auditData.systemHealth.memoryRssMb} MB
                </p>
                <p className="text-[10px] font-semibold text-slate-500">
                  Phân hệ bật: {auditData.systemHealth.activeModulesCount}/
                  {auditData.systemHealth.totalModulesCount}
                </p>
              </div>
              <div className="vnsg-glass-card rounded-2xl p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <Activity className="h-3.5 w-3.5 text-[#c58e24]" /> Sự kiện Hệ thống (24h)
                </p>
                <p className="mt-1 font-mono text-lg font-black text-[#8c672b]">
                  {auditData.systemHealth.auditEvents24h}
                </p>
                <p className="text-[10px] font-semibold text-slate-500">
                  Cảnh báo bảo mật 24h: {auditData.systemHealth.securityEvents24h}
                </p>
              </div>
              <div className="vnsg-glass-card rounded-2xl p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <Radio className="h-3.5 w-3.5 text-emerald-600" /> Phiên truy cập Trực tuyến
                </p>
                <p className="mt-1 font-mono text-lg font-black text-[#2f6fed]">
                  {auditData.systemHealth.activeSessionsCount}
                </p>
                <p className="text-[10px] font-semibold text-slate-500">
                  Đang hoạt động trong 15 phút qua
                </p>
              </div>
            </div>
          )}

          {/* Root Admin Top Mode Switcher */}
          <div className="vnsg-glass-card flex flex-wrap gap-2 rounded-2xl p-2">
            {[
              { id: 'audit', label: `Log Hệ thống & Toàn nền tảng (${auditData.total})`, icon: ScrollText },
              { id: 'modules', label: `Phân hệ Nghiệp vụ (${modules.length})`, icon: Boxes },
              { id: 'architecture', label: '7 Giai đoạn • 5 Nhóm TS • VNSG-Shield', icon: Layers },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    pulseStepTransition();
                    setTab(item.id as typeof tab);
                    setBanner(null);
                  }}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                    active ? 'vnsg-cobalt-btn' : 'text-slate-600 hover:bg-white/80'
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

          {/* TAB 1: SYSTEM MODULES CRUD */}
          {tab === 'modules' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form
                onSubmit={(e) => void handleSubmitModule(e)}
                className="vnsg-glass-card space-y-3 rounded-[24px] p-5 lg:col-span-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                    <Crown className="h-4 w-4 text-[#c58e24]" />
                    {editingModId ? 'Chỉnh sửa Phân hệ Nghiệp vụ' : 'Thêm Phân hệ Nghiệp vụ Mới'}
                  </h2>
                  {editingModId && (
                    <button
                      type="button"
                      onClick={resetModForm}
                      className="text-[11px] font-bold text-[#2f6fed] hover:underline"
                    >
                      Hủy sửa
                    </button>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700">Mã phân hệ (IN HOA) *</label>
                  <input
                    required
                    disabled={Boolean(editingModId)}
                    value={modCode}
                    onChange={(e) => setModCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                    placeholder="VD: MOD_BANK_API"
                    className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Tên chức năng / Phân hệ *</label>
                  <input
                    required
                    minLength={2}
                    value={modName}
                    onChange={(e) => setModName(e.target.value)}
                    placeholder="VD: Cổng Kết nối Ngân hàng Open API"
                    className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Nhóm phân hệ *</label>
                  <SearchableSelect
                    value={modCategory}
                    onChange={(val) => setModCategory(val as VnsgModuleCategory)}
                    options={MODULE_CATEGORIES}
                    searchPlaceholder="Tìm nhanh nhóm phân hệ..."
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="text-xs font-bold text-slate-700">Đường dẫn Route *</label>
                    <input
                      required
                      value={modRoute}
                      onChange={(e) => setModRoute(e.target.value)}
                      placeholder="/cases"
                      className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Thứ tự</label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={modSort}
                      onChange={(e) => setModSort(e.target.value)}
                      className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Mô tả chức năng *</label>
                  <textarea
                    required
                    minLength={5}
                    rows={3}
                    value={modDesc}
                    onChange={(e) => setModDesc(e.target.value)}
                    placeholder="Mô tả phạm vi nghiệp vụ và đối tượng sử dụng của phân hệ..."
                    className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={modBusy}
                  className="vnsg-cobalt-btn flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-bold disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {modBusy ? 'Đang lưu...' : editingModId ? 'Lưu cập nhật phân hệ' : 'Thêm phân hệ ngay'}
                </button>
              </form>

              <div className="vnsg-glass-card rounded-[24px] p-5 lg:col-span-8">
                <div className="mb-4 flex flex-wrap items-center gap-2.5">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      value={modSearch}
                      onChange={(e) => setModSearch(e.target.value)}
                      placeholder="Tìm mã, tên phân hệ, route..."
                      className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                    />
                  </div>
                  <div className="w-48">
                    <SearchableSelect
                      value={modCategoryFilter}
                      onChange={setModCategoryFilter}
                      options={[
                        { value: 'ALL', label: 'Tất cả nhóm phân hệ' },
                        ...MODULE_CATEGORIES,
                      ]}
                      searchPlaceholder="Tìm nhanh nhóm..."
                    />
                  </div>
                  <div className="w-40">
                    <SearchableSelect
                      value={modStatusFilter}
                      onChange={setModStatusFilter}
                      options={[
                        { value: 'ALL', label: 'Mọi trạng thái' },
                        { value: 'ENABLED', label: 'Đang kích hoạt' },
                        { value: 'DISABLED', label: 'Đã vô hiệu hóa' },
                      ]}
                      searchPlaceholder="Trạng thái..."
                    />
                  </div>
                  <div className="w-36">
                    <GlassDatePicker
                      value={modFromDate}
                      onChange={setModFromDate}
                      placeholder="Từ ngày"
                      ariaLabel="Lọc phân hệ từ ngày"
                    />
                  </div>
                  <div className="w-36">
                    <GlassDatePicker
                      value={modToDate}
                      onChange={setModToDate}
                      placeholder="Đến ngày"
                      ariaLabel="Lọc phân hệ đến ngày"
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  {modPagination.pageItems.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      Không có phân hệ nào phù hợp bộ lọc.
                    </p>
                  ) : (
                    modPagination.pageItems.map((m) => (
                      <div
                        key={m.id}
                        className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-4 text-xs ${
                          m.isEnabled
                            ? 'border-white/90 bg-white/80'
                            : 'border-rose-200 bg-rose-50/70 opacity-85'
                        }`}
                      >
                        <div className="min-w-[220px] flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-black text-[#2f6fed]">
                              {m.moduleCode}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                              {m.routePath}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                m.isEnabled
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {m.isEnabled ? 'Hoạt động' : 'Vô hiệu hóa'}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-extrabold text-slate-900">{m.moduleName}</p>
                          <p className="mt-0.5 text-[11px] text-slate-600">{m.description}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditModule(m)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-[#2f6fed] hover:text-[#2f6fed]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingModConfirm({
                                kind: 'TOGGLE',
                                mod: m,
                                config: {
                                  title: m.isEnabled
                                    ? `Vô hiệu hóa phân hệ ${m.moduleCode}?`
                                    : `Kích hoạt lại phân hệ ${m.moduleCode}?`,
                                  description: m.isEnabled
                                    ? `Phân hệ "${m.moduleName}" (${m.routePath}) sẽ bị vô hiệu hóa trên toàn hệ thống.`
                                    : `Khôi phục hoạt động phân hệ "${m.moduleName}" (${m.routePath}).`,
                                  confirmLabel: m.isEnabled ? 'Xác nhận Vô hiệu hóa' : 'Xác nhận Kích hoạt',
                                  tone: m.isEnabled ? 'warn' : 'approve',
                                  reasonLabel: 'Ghi chú thay đổi phân hệ (nếu có)',
                                  requireReason: false,
                                },
                              })
                            }
                            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold ${
                              m.isEnabled
                                ? 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                          >
                            <Power className="h-3.5 w-3.5" />
                            {m.isEnabled ? 'Vô hiệu hóa' : 'Kích hoạt'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingModConfirm({
                                kind: 'DELETE',
                                mod: m,
                                config: {
                                  title: `Xóa phân hệ ${m.moduleCode}?`,
                                  description: `Xóa vĩnh viễn phân hệ "${m.moduleName}" (${m.routePath}) khỏi danh mục hệ thống.`,
                                  confirmLabel: 'Xác nhận Xóa',
                                  tone: 'reject',
                                  reasonLabel: 'Nguyên do xóa phân hệ',
                                  requireReason: true,
                                  minReasonLength: 5,
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <DataTablePagination
                  totalItems={modPagination.totalItems}
                  page={modPagination.page}
                  pageSize={modPagination.pageSize}
                  onPageChange={modPagination.setPage}
                  onPageSizeChange={modPagination.setPageSize}
                />
              </div>
            </div>
          )}

          {/* TAB 2: AUDIT LOG (SYSTEM USERS & ORGANIZATIONS + MANUAL AUDIT FORM — ROOT ADMIN ONLY) */}
          {tab === 'audit' && (
            <div className="space-y-5">
              {/* Manual Audit Entry Form */}
              <form
                onSubmit={(e) => void handleRecordManualAudit(e)}
                className="vnsg-glass-card grid grid-cols-1 gap-3 rounded-[24px] p-5 md:grid-cols-12"
              >
                <div className="md:col-span-12">
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <ScrollText className="h-4 w-4 text-[#c58e24]" />
                    Ghi Log Kiểm toán Người dùng Hệ thống &amp; Tổ chức (SHA-256 Bất biến — Chỉ Root Admin)
                  </h2>
                </div>
                <div className="md:col-span-3">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">Phạm vi Log *</label>
                  <SearchableSelect
                    value={manualLogScope}
                    onChange={(val) => setManualLogScope(val as 'USER' | 'ORGANIZATION' | 'SYSTEM')}
                    options={LOG_SCOPE_OPTIONS}
                    searchPlaceholder="Chọn phạm vi log..."
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">Tổ chức áp dụng *</label>
                  <SearchableSelect
                    value={manualTargetTenantId}
                    onChange={setManualTargetTenantId}
                    options={[
                      { value: 'SELF', label: `Tổ chức hiện tại (${user?.tenantCode ?? 'VNSG-DEFAULT'})` },
                      ...auditData.availableTenants.map((t) => ({
                        value: t.id,
                        label: `${t.code} — ${t.legalName}`,
                      })),
                    ]}
                    searchPlaceholder="Tìm nhanh tổ chức..."
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">Loại đối tượng *</label>
                  <SearchableSelect
                    value={manualEntityType}
                    onChange={setManualEntityType}
                    options={AUDIT_ENTITY_PRESETS}
                    searchPlaceholder="Tìm nhanh loại đối tượng..."
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">Mã đối tượng *</label>
                  <input
                    required
                    value={manualEntityId}
                    onChange={(e) => setManualEntityId(e.target.value)}
                    placeholder="ROOT-AUDIT"
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">Mã hành động *</label>
                  <input
                    required
                    value={manualAction}
                    onChange={(e) => setManualAction(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                    placeholder="ROOT_AUDIT_REVIEW"
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div className="md:col-span-7">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">Nội dung ghi log *</label>
                  <input
                    required
                    minLength={5}
                    value={manualSummary}
                    onChange={(e) => setManualSummary(e.target.value)}
                    placeholder="Ghi nhận kiểm toán hoạt động người dùng hoặc tổ chức..."
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex items-end md:col-span-2">
                  <button
                    type="submit"
                    disabled={auditBusy}
                    className="vnsg-cobalt-btn w-full rounded-xl py-2 text-xs font-bold disabled:opacity-60"
                  >
                    {auditBusy ? 'Đang ghi...' : 'Ghi Log SHA-256'}
                  </button>
                </div>
              </form>

              {/* Filter & Paginated Audit Log Table (User Logs + Organization Logs) */}
              <div className="vnsg-glass-card rounded-[24px] p-5">
                {/* Quick Scope Pills */}
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 rounded-full bg-white/80 p-1">
                    {[
                      { id: 'ALL', label: 'Tất cả Nhật ký' },
                      { id: 'SYSTEM', label: 'Log Hệ thống Lõi' },
                      { id: 'USER', label: 'Log Người dùng' },
                      { id: 'ORGANIZATION', label: 'Log Tổ chức' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setAuditScopeFilter(s.id as typeof auditScopeFilter);
                          setAuditPage(1);
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          auditScopeFilter === s.id
                            ? 'vnsg-cobalt-btn'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <IconRefreshButton
                    loading={refreshing}
                    title="Làm mới bảng nhật ký hệ thống"
                    onClick={() => void loadAuditLogs(true)}
                  />
                </div>

                <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-7">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      value={auditSearch}
                      onChange={(e) => {
                        setAuditSearch(e.target.value);
                        setAuditPage(1);
                      }}
                      placeholder="Tìm mã tổ chức, Gmail, hành động..."
                      className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                    />
                  </div>
                  <SearchableSelect
                    value={auditTenantFilter}
                    onChange={(val) => {
                      setAuditTenantFilter(val);
                      setAuditPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: 'Tất cả tổ chức' },
                      ...auditData.availableTenants.map((t) => ({
                        value: t.id,
                        label: `${t.code} — ${t.legalName}`,
                      })),
                    ]}
                    searchPlaceholder="Lọc theo tổ chức..."
                  />
                  <SearchableSelect
                    value={auditActorFilter}
                    onChange={(val) => {
                      setAuditActorFilter(val);
                      setAuditPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: 'Tất cả người dùng' },
                      ...auditData.availableUsers.map((u) => ({
                        value: u.id,
                        label: `${u.fullName} (${u.email})`,
                      })),
                    ]}
                    searchPlaceholder="Lọc theo người dùng..."
                  />
                  <SearchableSelect
                    value={auditEntityFilter}
                    onChange={(val) => {
                      setAuditEntityFilter(val);
                      setAuditPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: 'Tất cả đối tượng' },
                      ...auditData.availableEntityTypes.map((e) => ({ value: e, label: e })),
                    ]}
                    searchPlaceholder="Tìm loại đối tượng..."
                  />
                  <SearchableSelect
                    value={auditActionFilter}
                    onChange={(val) => {
                      setAuditActionFilter(val);
                      setAuditPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: 'Tất cả hành động' },
                      ...auditData.availableActions.map((a) => ({ value: a, label: a })),
                    ]}
                    searchPlaceholder="Tìm hành động..."
                  />
                  <GlassDatePicker
                    value={auditFromDate}
                    onChange={(val) => {
                      setAuditFromDate(val);
                      setAuditPage(1);
                    }}
                    placeholder="Từ ngày"
                    ariaLabel="Log hệ thống từ ngày"
                  />
                  <GlassDatePicker
                    value={auditToDate}
                    onChange={(val) => {
                      setAuditToDate(val);
                      setAuditPage(1);
                    }}
                    placeholder="Đến ngày"
                    ariaLabel="Log hệ thống đến ngày"
                  />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500">
                        <th className="p-2.5">#</th>
                        <th className="p-2.5">Thời gian</th>
                        <th className="p-2.5">Tổ chức</th>
                        <th className="p-2.5">Người thao tác</th>
                        <th className="p-2.5">Hành động &amp; Đối tượng</th>
                        <th className="p-2.5">Chi tiết &amp; Mã băm SHA-256</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {auditData.items.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-400">
                            Chưa có bản ghi nhật ký thao tác nào phù hợp bộ lọc.
                          </td>
                        </tr>
                      ) : (
                        auditData.items.map((row) => (
                          <tr key={row.id} className="hover:bg-white/75">
                            <td className="p-2.5 font-mono font-bold text-slate-500">
                              #{row.sequenceNo}
                            </td>
                            <td className="whitespace-nowrap p-2.5 font-mono text-[11px] text-slate-600">
                              {row.createdAt.slice(0, 19).replace('T', ' ')}
                            </td>
                            <td className="p-2.5">
                              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-black text-[#7a5010]">
                                {row.tenantCode}
                              </span>
                              <p className="mt-0.5 max-w-[160px] truncate text-[10px] text-slate-500">
                                {row.tenantName}
                              </p>
                            </td>
                            <td className="p-2.5">
                              <p className="font-bold text-slate-900">{row.actorName}</p>
                              <p className="font-mono text-[10px] text-slate-500">
                                {row.actorEmail} • {row.actorRole}
                              </p>
                            </td>
                            <td className="p-2.5">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#2f6fed]">
                                  {row.action}
                                </span>
                                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">
                                  {row.logScope}
                                </span>
                              </div>
                              <p className="mt-1 font-mono text-[10px] text-slate-500">
                                {row.entityType} • {row.entityId.slice(0, 14)}
                              </p>
                            </td>
                            <td className="max-w-xs p-2.5">
                              <p className="truncate font-mono text-[10px] text-slate-600">
                                {JSON.stringify(row.payloadJson)}
                              </p>
                              <p className="mt-0.5 font-mono text-[9px] text-emerald-700">
                                SHA-256: {row.recordHash.slice(0, 22)}...
                              </p>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <DataTablePagination
                  totalItems={auditData.total}
                  page={auditData.page}
                  pageSize={auditPageSize}
                  onPageChange={setAuditPage}
                  onPageSizeChange={setAuditPageSize}
                />
              </div>
            </div>
          )}

          {/* TAB 3: CORE SYSTEM ARCHITECTURE (MOVED FROM FAQ — ROOT ADMIN ONLY) */}
          {tab === 'architecture' && <SystemArchitecturePanel />}
        </div>
      )}

      <ActionConfirmModal
        open={Boolean(pendingModConfirm)}
        config={pendingModConfirm?.config ?? null}
        busy={modBusy}
        onCancel={() => setPendingModConfirm(null)}
        onConfirm={async () => {
          if (!pendingModConfirm) return;
          if (pendingModConfirm.kind === 'TOGGLE') {
            await handleToggleModule(pendingModConfirm.mod);
          } else {
            await handleDeleteModule(pendingModConfirm.mod);
          }
          setPendingModConfirm(null);
        }}
      />
    </AppShell>
  );
}
