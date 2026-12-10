'use client';

import { useCallback, useEffect, useState } from 'react';
import { ScrollText, Search, ShieldAlert, Building2, UserCheck, Calendar } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import { DataTablePagination } from '@/components/ui/data-table-pagination';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface AdminUserLogItem {
  id: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  sequenceNo: number;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  payloadJson: Record<string, unknown>;
  recordHash: string;
  createdAt: string;
}

interface AdminUserLogsResponse {
  items: AdminUserLogItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableActions: string[];
  availableTenants: Array<{ id: string; code: string; legalName: string }>;
  availableUsers: Array<{ id: string; fullName: string; email: string; role: string }>;
}

export default function AdminUserLogsPage() {
  const { user, isPlatformAdmin } = useRbac();

  const [data, setData] = useState<AdminUserLogsResponse | null>(null);
  const [tenantId, setTenantId] = useState('ALL');
  const [actorUserId, setActorUserId] = useState('ALL');
  const [action, setAction] = useState('ALL');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<5 | 10 | 20 | 50>(10);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!isPlatformAdmin) return;
    setLoading(true);
    setProgress(35);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        ...(tenantId !== 'ALL' ? { tenantId } : {}),
        ...(actorUserId !== 'ALL' ? { actorUserId } : {}),
        ...(action !== 'ALL' ? { action } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
      });
      setProgress(70);
      const res = await vnsgApiRequest<AdminUserLogsResponse>(
        `/admin/user-logs?${qs.toString()}`,
        { suppressGlobalProgress: true },
      );
      setData(res);
      setProgress(100);
    } catch (err) {
      setErrorMsg(
        err instanceof VnsgApiError
          ? err.message
          : 'Không thể tải danh sách Nhật ký Người dùng.',
      );
    } finally {
      window.setTimeout(() => {
        setLoading(false);
        setProgress(0);
      }, 250);
    }
  }, [isPlatformAdmin, page, pageSize, tenantId, actorUserId, action, search, fromDate, toDate]);

  useEffect(() => {
    if (!user || !isPlatformAdmin) return;
    void loadLogs();
  }, [user, isPlatformAdmin, loadLogs]);

  if (!isPlatformAdmin) {
    return (
      <AppShell requireAuth title="Quản trị Log Người dùng">
        <div className="vnsg-glass-card rounded-[24px] p-8 text-center">
          <ShieldAlert className="mx-auto mb-2 h-8 w-8 text-rose-500" />
          <p className="text-sm font-black text-slate-900">
            Chức năng chỉ dành cho Quản trị viên Hệ thống.
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      requireAuth
      title="Quản trị Log Người dùng"
      subtitle="Giám sát lịch sử thao tác của người dùng trên toàn nền tảng theo tổ chức, tài khoản và khoảng thời gian"
      headerAction={
        <IconRefreshButton
          onClick={() => void loadLogs()}
          loading={loading}
          title="Làm mới Nhật ký Người dùng"
        />
      }
    >
      <div className="space-y-4">
        <SystemProgressBar
          visible={loading}
          progress={progress}
          label="Đang tải Nhật ký hoạt động người dùng..."
        />

        {/* Bộ lọc đầy đủ: Tổ chức, Người dùng, Hành động, Từ khóa, Từ ngày - Đến ngày */}
        <div className="vnsg-glass-card grid grid-cols-1 gap-3 rounded-[24px] p-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-[11px] font-bold text-slate-600">
              Tìm theo tên, email, nội dung
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm tên user, mã tổ chức, thao tác..."
                className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Tổ chức</label>
            <SearchableSelect
              value={tenantId}
              onChange={(v) => {
                setTenantId(v);
                setPage(1);
              }}
              searchPlaceholder="Tìm tổ chức..."
              options={[
                { value: 'ALL', label: 'Tất cả Tổ chức' },
                ...(data?.availableTenants ?? []).map((t) => ({
                  value: t.id,
                  label: `${t.code} — ${t.legalName}`,
                })),
              ]}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Người dùng</label>
            <SearchableSelect
              value={actorUserId}
              onChange={(v) => {
                setActorUserId(v);
                setPage(1);
              }}
              searchPlaceholder="Tìm người dùng..."
              options={[
                { value: 'ALL', label: 'Mọi tài khoản' },
                ...(data?.availableUsers ?? []).map((u) => ({
                  value: u.id,
                  label: `${u.fullName} (${u.email})`,
                })),
              ]}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Từ ngày</label>
            <GlassDatePicker
              value={fromDate}
              onChange={(d) => {
                setFromDate(d);
                setPage(1);
              }}
              allowClear
              placeholder="Từ ngày"
              maxDate={toDate || undefined}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Đến ngày</label>
            <GlassDatePicker
              value={toDate}
              onChange={(d) => {
                setToDate(d);
                setPage(1);
              }}
              allowClear
              placeholder="Đến ngày"
              minDate={fromDate || undefined}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-[11px] font-bold text-slate-600">Hành động</label>
            <SearchableSelect
              value={action}
              onChange={(v) => {
                setAction(v);
                setPage(1);
              }}
              searchPlaceholder="Tìm loại thao tác..."
              options={[
                { value: 'ALL', label: 'Tất cả thao tác' },
                ...(data?.availableActions ?? []).map((a) => ({ value: a, label: a })),
              ]}
            />
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Logs List */}
        <div className="vnsg-glass-card rounded-[24px] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <ScrollText className="h-4 w-4 text-[#2f6fed]" />
              Danh sách Nhật ký Thao tác Người dùng ({data?.total ?? 0} bản ghi)
            </h2>
          </div>

          {!data || data.items.length === 0 ? (
            <p className="py-10 text-center text-xs font-semibold text-slate-500">
              Không tìm thấy bản ghi nhật ký nào khớp bộ lọc.
            </p>
          ) : (
            <div className="space-y-2">
              {data.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-white/90 bg-white/85 p-3.5 text-xs shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-[10px] font-black text-[#1d4ed8]">
                          {item.action}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                          {item.entityType}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-[#8f6015]">
                          <Building2 className="h-3 w-3" />
                          {item.tenantName} ({item.tenantCode})
                        </span>
                      </div>
                      <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-800">
                        <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{item.actorName}</span>
                        {item.actorEmail && (
                          <span className="font-mono font-normal text-slate-500">
                            ({item.actorEmail})
                          </span>
                        )}
                      </p>
                      {Object.keys(item.payloadJson ?? {}).length > 0 && (
                        <p className="break-words font-mono text-[10px] text-slate-500 [overflow-wrap:anywhere]">
                          {JSON.stringify(item.payloadJson)}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right font-mono text-[10px] text-slate-500">
                      <p className="inline-flex items-center gap-1 font-bold text-slate-700">
                        <Calendar className="h-3 w-3 text-[#2f6fed]" />
                        {new Date(item.createdAt).toLocaleString('vi-VN')}
                      </p>
                      <p className="mt-0.5 text-[9px] text-slate-400">
                        SHA: {item.recordHash.slice(0, 14)}...
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <DataTablePagination
            totalItems={data?.total ?? 0}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </div>
      </div>
    </AppShell>
  );
}
