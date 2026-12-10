'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { History, Search, FolderKanban, UserCheck, Calendar, ArrowUpRight } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import { DataTablePagination } from '@/components/ui/data-table-pagination';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface OrgCaseLogItem {
  id: string;
  sequenceNo: number;
  caseId: string | null;
  caseCode: string;
  assetName: string;
  entityType: string;
  entityId: string;
  action: string;
  reason: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  payloadJson: Record<string, unknown>;
  recordHash: string;
  createdAt: string;
}

interface OrgCaseLogsResponse {
  items: OrgCaseLogItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableCases: Array<{
    id: string;
    caseCode: string;
    assetName: string;
    currentStage: string;
  }>;
}

export default function OrganizationCaseLogsPage() {
  const { user, isPlatformAdmin } = useRbac();

  const [data, setData] = useState<OrgCaseLogsResponse | null>(null);
  const [caseId, setCaseId] = useState('ALL');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<5 | 10 | 20 | 50>(10);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCaseLogs = useCallback(async () => {
    if (!user || isPlatformAdmin) return;
    setLoading(true);
    setProgress(40);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        ...(caseId !== 'ALL' ? { caseId } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
      });
      setProgress(75);
      const res = await vnsgApiRequest<OrgCaseLogsResponse>(
        `/cases/organization-logs?${qs.toString()}`,
        { suppressGlobalProgress: true },
      );
      setData(res);
      setProgress(100);
    } catch (err) {
      setErrorMsg(
        err instanceof VnsgApiError ? err.message : 'Không thể tải Nhật ký Hồ sơ của tổ chức.',
      );
    } finally {
      window.setTimeout(() => {
        setLoading(false);
        setProgress(0);
      }, 240);
    }
  }, [user, isPlatformAdmin, page, pageSize, caseId, search, fromDate, toDate]);

  useEffect(() => {
    if (user && !isPlatformAdmin) void loadCaseLogs();
  }, [user, isPlatformAdmin, loadCaseLogs]);

  return (
    <AppShell
      requireAuth
      title="Nhật ký Hồ sơ Thẩm định"
      subtitle="Theo dõi toàn bộ lịch sử phê duyệt, từ chối, lý do xử lý, khảo sát, tính giá và ký số bất biến của từng bộ hồ sơ trong tổ chức"
      headerAction={
        <IconRefreshButton
          onClick={() => void loadCaseLogs()}
          loading={loading}
          title="Làm mới Nhật ký Hồ sơ"
        />
      }
    >
      <div className="space-y-4">
        <SystemProgressBar
          visible={loading}
          progress={progress}
          label="Đang đồng bộ Nhật ký Hồ sơ của Tổ chức..."
        />

        {/* Bộ lọc theo Hồ sơ, Tên/Từ khóa, Từ ngày - Đến ngày */}
        <div className="vnsg-glass-card grid grid-cols-1 gap-3 rounded-[24px] p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-[11px] font-bold text-slate-600">
              Chọn bộ Hồ sơ thẩm định
            </label>
            <SearchableSelect
              value={caseId}
              onChange={(v) => {
                setCaseId(v);
                setPage(1);
              }}
              searchPlaceholder="Tìm nhanh mã hồ sơ hoặc tên tài sản..."
              options={[
                { value: 'ALL', label: 'Tất cả bộ hồ sơ của Tổ chức' },
                ...(data?.availableCases ?? []).map((c) => ({
                  value: c.id,
                  label: `${c.caseCode} — ${c.assetName}`,
                })),
              ]}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">
              Từ khóa / Người xử lý
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm hành động, lý do..."
                className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
              />
            </div>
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
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
            {errorMsg}
          </div>
        )}

        <div className="vnsg-glass-card rounded-[24px] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
              <History className="h-4 w-4 text-[#2f6fed]" />
              Lịch sử Thao tác Hồ sơ ({data?.total ?? 0} bản ghi bất biến SHA-256)
            </h2>
          </div>

          {!data || data.items.length === 0 ? (
            <p className="py-10 text-center text-xs font-semibold text-slate-500">
              Chưa có nhật ký hồ sơ nào phù hợp với bộ lọc hiện tại.
            </p>
          ) : (
            <div className="space-y-2">
              {data.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-white/90 bg-white/85 p-3.5 text-xs shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-[10px] font-black text-[#1d4ed8]">
                          <FolderKanban className="h-3 w-3" />
                          {item.caseCode}
                        </span>
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-extrabold text-[#8f6015]">
                          {item.action}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                          {item.entityType}
                        </span>
                      </div>
                      <p className="truncate font-bold text-slate-900">{item.assetName}</p>
                      <p className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                        <strong className="text-slate-800">{item.actorName}</strong>
                        {item.actorEmail && (
                          <span className="font-mono text-[10px] text-slate-400">
                            ({item.actorEmail})
                          </span>
                        )}
                      </p>
                      {item.reason && (
                        <p className="break-words rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-[11px] font-semibold text-amber-950 [overflow-wrap:anywhere]">
                          Lý do / Ghi chú: {item.reason}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5 text-right font-mono text-[10px] text-slate-500">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                        <Calendar className="h-3 w-3 text-[#2f6fed]" />
                        {new Date(item.createdAt).toLocaleString('vi-VN')}
                      </span>
                      <span className="text-[9px] text-slate-400">
                        SHA-256: {item.recordHash.slice(0, 14)}...
                      </span>
                      {item.caseId && (
                        <Link
                          href={`/cases/${item.caseId}?tab=worm`}
                          className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 px-2.5 py-1 font-sans text-[10px] font-bold text-[#1d4ed8] hover:bg-blue-100"
                        >
                          Mở hồ sơ <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      )}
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
