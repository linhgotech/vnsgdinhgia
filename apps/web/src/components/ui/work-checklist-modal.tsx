'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  ClipboardCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  ArrowRight,
  Bell,
  Activity,
  ShieldAlert,
} from 'lucide-react';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import { useRbac } from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
import { vnsgApiRequest } from '@/lib/api-client';
import type { NotificationItemDto } from '@/components/ui/golden-bell-notifications';

interface BottleneckItem {
  caseId: string;
  caseCode: string;
  assetName: string;
  slaState: 'ON_TRACK' | 'WARNING' | 'BREACHED';
  reason: string;
  stage: string;
}

interface WorkChecklistModalProps {
  open: boolean;
  onClose: () => void;
  onCountChange?: (count: number) => void;
}

export function WorkChecklistModal({ open, onClose, onCountChange }: WorkChecklistModalProps) {
  const router = useRouter();
  const { user, isPlatformAdmin, isRootAdmin } = useRbac();
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [notifications, setNotifications] = useState<NotificationItemDto[]>([]);
  const [bottlenecks, setBottlenecks] = useState<BottleneckItem[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'URGENT' | 'UPCOMING' | 'USER_LOG' | 'SYSTEM_LOG'>('ALL');
  const [loading, setLoading] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0);

  const loadTasks = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setSyncProgress(35);
    try {
      if (isPlatformAdmin) {
        const notifRes = await vnsgApiRequest<{ unreadCount: number; items: NotificationItemDto[] }>(
          '/notifications',
          { suppressGlobalProgress: true },
        ).catch(() => ({ unreadCount: 0, items: [] }));
        setNotifications(notifRes.items ?? []);
        setBottlenecks([]);
      } else {
        const [notifRes, dashRes] = await Promise.all([
          vnsgApiRequest<{ unreadCount: number; items: NotificationItemDto[] }>('/notifications', {
            suppressGlobalProgress: true,
          }).catch(() => ({ unreadCount: 0, items: [] })),
          vnsgApiRequest<{ bottlenecks?: BottleneckItem[] }>('/cases/dashboard-summary', {
            suppressGlobalProgress: true,
          }).catch(() => ({ bottlenecks: [] })),
        ]);
        setNotifications(notifRes.items ?? []);
        setBottlenecks(dashRes.bottlenecks ?? []);
      }
      setSyncProgress(100);
    } finally {
      window.setTimeout(() => {
        setLoading(false);
        setSyncProgress(0);
      }, 220);
    }
  }, [user, isPlatformAdmin]);

  useEffect(() => {
    if (!user) return;
    void loadTasks();
    if (isPlatformAdmin) {
      const t = window.setInterval(() => {
        void loadTasks();
      }, 25_000);
      return () => window.clearInterval(t);
    }
    return undefined;
  }, [user, loadTasks, isPlatformAdmin]);

  useEffect(() => {
    if (open) {
      void loadTasks();
    }
  }, [open, loadTasks]);

  const unifiedTasks = useMemo(() => {
    const items: Array<{
      id: string;
      urgency: 'BREACHED' | 'WARNING' | 'ACTION';
      source: NotificationItemDto['source'] | 'SLA';
      title: string;
      subtitle: string;
      badge: string;
      timestamp?: string;
      targetUrl: string;
      notifId?: string;
    }> = [];

    if (isPlatformAdmin) {
      for (const n of notifications) {
        items.push({
          id: n.id,
          urgency: n.severity === 'WARNING' ? 'WARNING' : 'ACTION',
          source: n.source,
          title: n.title,
          subtitle: n.message,
          badge: n.source === 'ADMIN_SYSTEM_LOG' ? 'LOG HỆ THỐNG 24H' : 'LOG NGƯỜI DÙNG 24H',
          timestamp: new Date(n.createdAt).toLocaleString('vi-VN'),
          targetUrl: n.targetUrl || '/admin-logs',
        });
      }
      return items;
    }

    for (const b of bottlenecks) {
      items.push({
        id: `sla-${b.caseId}`,
        urgency: b.slaState === 'BREACHED' ? 'BREACHED' : 'WARNING',
        source: 'SLA',
        title: `${b.caseCode} — ${b.assetName}`,
        subtitle: b.reason,
        badge:
          b.slaState === 'BREACHED'
            ? 'QUÁ HẠN SLA'
            : b.slaState === 'WARNING'
              ? 'SẮP ĐẾN HẠN'
              : 'THIẾU PHÁP LÝ',
        targetUrl: `/cases/${b.caseId}`,
      });
    }

    for (const n of notifications) {
      if (n.isRead && n.source === 'PERSISTED') continue;
      items.push({
        id: `notif-${n.id}`,
        urgency: n.severity === 'WARNING' ? 'WARNING' : 'ACTION',
        source: n.source,
        title: n.title,
        subtitle: n.message,
        badge: n.source === 'LIVE_TASK' ? 'VIỆC CẦN LÀM NGAY' : 'THÔNG BÁO MỚI',
        timestamp: new Date(n.createdAt).toLocaleString('vi-VN'),
        targetUrl: n.targetUrl || '/dashboard',
        notifId: n.id,
      });
    }

    return items;
  }, [bottlenecks, notifications, isPlatformAdmin]);

  useEffect(() => {
    onCountChange?.(unifiedTasks.length);
  }, [unifiedTasks.length, onCountChange]);

  const visibleTasks = useMemo(() => {
    if (filter === 'URGENT') {
      return unifiedTasks.filter((t) => t.urgency === 'BREACHED' || t.urgency === 'WARNING');
    }
    if (filter === 'UPCOMING') {
      return unifiedTasks.filter((t) => t.urgency === 'ACTION');
    }
    if (filter === 'USER_LOG') {
      return unifiedTasks.filter((t) => t.source === 'ADMIN_USER_LOG');
    }
    if (filter === 'SYSTEM_LOG') {
      return unifiedTasks.filter((t) => t.source === 'ADMIN_SYSTEM_LOG');
    }
    return unifiedTasks;
  }, [unifiedTasks, filter]);

  function handleNavigate(task: (typeof unifiedTasks)[number]) {
    onClose();
    pulseStepTransition();
    if (task.notifId && !isPlatformAdmin) {
      void vnsgApiRequest(`/notifications/${encodeURIComponent(task.notifId)}/read`, {
        method: 'PATCH',
        suppressGlobalProgress: true,
      }).catch(() => undefined);
    }
    router.push(task.targetUrl);
  }

  if (!open || !user) return null;

  const urgentCount = unifiedTasks.filter(
    (t) => t.urgency === 'BREACHED' || t.urgency === 'WARNING',
  ).length;
  const userLogCount = unifiedTasks.filter((t) => t.source === 'ADMIN_USER_LOG').length;
  const sysLogCount = unifiedTasks.filter((t) => t.source === 'ADMIN_SYSTEM_LOG').length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="work-checklist-title"
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/45 p-3 backdrop-blur-sm sm:p-5"
    >
      <div className="vnsg-glass-shell relative flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border border-[#e3c683]/85 bg-white/95 shadow-[0_32px_70px_-16px_rgba(15,23,42,0.38)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-amber-100 bg-gradient-to-r from-[#fff9ea] via-white to-[#eef4ff] px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#c58e24] to-[#2f6fed] text-white shadow-sm">
              {isPlatformAdmin ? (
                <Activity className="h-5 w-5" />
              ) : (
                <ClipboardCheck className="h-5 w-5" />
              )}
            </span>
            <div>
              <h2 id="work-checklist-title" className="text-base font-black text-slate-900">
                {isPlatformAdmin
                  ? isRootAdmin
                    ? 'Nhật ký Realtime 24h (Người dùng & Hệ thống)'
                    : 'Nhật ký Hoạt động Người dùng Realtime 24h'
                  : 'Checklist Công việc & Cảnh báo SLA của bạn'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {isPlatformAdmin
                  ? 'Theo dõi trực tiếp các thao tác trong 24 giờ gần nhất đồng bộ với Chuông Vàng.'
                  : 'Đồng bộ trực tiếp với Chuông Vàng • Bấm vào bất kỳ đầu việc nào để điều hướng thẳng tới bước đang chờ xử lý.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="rounded-xl bg-white/80 p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary Filter Pills + Icon-only Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`rounded-full px-3.5 py-1.5 transition ${
                filter === 'ALL' ? 'vnsg-cobalt-btn' : 'bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({unifiedTasks.length})
            </button>

            {isPlatformAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => setFilter('USER_LOG')}
                  className={`rounded-full px-3.5 py-1.5 transition ${
                    filter === 'USER_LOG'
                      ? 'bg-[#c58e24] text-white shadow-sm'
                      : 'bg-white text-[#7a5010] hover:bg-amber-50'
                  }`}
                >
                  Log Người dùng ({userLogCount})
                </button>
                {isRootAdmin && (
                  <button
                    type="button"
                    onClick={() => setFilter('SYSTEM_LOG')}
                    className={`rounded-full px-3.5 py-1.5 transition ${
                      filter === 'SYSTEM_LOG'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'bg-white text-rose-700 hover:bg-rose-50'
                    }`}
                  >
                    Log Hệ thống ({sysLogCount})
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setFilter('URGENT')}
                  className={`rounded-full px-3.5 py-1.5 transition ${
                    filter === 'URGENT'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'bg-white text-rose-700 hover:bg-rose-50'
                  }`}
                >
                  Quá hạn / Sắp đến hạn ({urgentCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('UPCOMING')}
                  className={`rounded-full px-3.5 py-1.5 transition ${
                    filter === 'UPCOMING'
                      ? 'bg-[#c58e24] text-white shadow-sm'
                      : 'bg-white text-[#7a5010] hover:bg-amber-50'
                  }`}
                >
                  Cần xử lý ({unifiedTasks.length - urgentCount})
                </button>
              </>
            )}
          </div>

          <IconRefreshButton
            onClick={() => void loadTasks()}
            loading={loading}
            title="Làm mới dữ liệu"
          />
        </div>

        {/* Task / Realtime Log List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
          <SystemProgressBar
            visible={loading}
            progress={syncProgress}
            label={
              isPlatformAdmin
                ? 'Đang đồng bộ nhật ký Realtime 24h...'
                : 'Đang đồng bộ Checklist công việc & cảnh báo SLA...'
            }
          />

          {!loading && visibleTasks.length === 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-8 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
              <p className="text-sm font-extrabold text-emerald-900">
                {isPlatformAdmin
                  ? 'Hệ thống ổn định — chưa phát sinh sự kiện mới trong 24 giờ qua.'
                  : 'Tuyệt vời! Bạn không có hồ sơ quá hạn hay đầu việc tồn đọng nào.'}
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                Bạn có thể mở lại bảng này bất cứ lúc nào bằng biểu tượng lối tắt cạnh Chuông Vàng.
              </p>
            </div>
          ) : (
            visibleTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => handleNavigate(task)}
                className={`group flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition hover:shadow-md ${
                  task.urgency === 'BREACHED'
                    ? 'border-rose-200 bg-rose-50/80 hover:border-rose-400'
                    : task.urgency === 'WARNING'
                      ? 'border-amber-200 bg-amber-50/75 hover:border-amber-400'
                      : 'border-slate-200/80 bg-white hover:border-[#2f6fed]/60'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    task.urgency === 'BREACHED'
                      ? 'bg-rose-600 text-white'
                      : task.urgency === 'WARNING'
                        ? 'bg-amber-500 text-white'
                        : 'bg-blue-100 text-[#2f6fed]'
                  }`}
                >
                  {task.source === 'ADMIN_SYSTEM_LOG' ? (
                    <ShieldAlert className="h-4 w-4" />
                  ) : task.urgency === 'BREACHED' ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : task.urgency === 'WARNING' ? (
                    <Clock className="h-4 w-4" />
                  ) : (
                    <Bell className="h-4 w-4" />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        task.urgency === 'BREACHED'
                          ? 'bg-rose-600 text-white'
                          : task.urgency === 'WARNING'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-blue-50 text-[#2f6fed]'
                      }`}
                    >
                      {task.badge}
                    </span>
                    <p className="truncate text-xs font-extrabold text-slate-900">{task.title}</p>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-600">
                    {task.subtitle}
                  </p>
                  {task.timestamp && (
                    <p className="mt-1 font-mono text-[10px] text-slate-400">{task.timestamp}</p>
                  )}
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 self-center rounded-full bg-white/90 px-3 py-1.5 text-[11px] font-bold text-[#2f6fed] shadow-sm transition group-hover:bg-[#2f6fed] group-hover:text-white">
                  {isPlatformAdmin ? 'Xem chi tiết' : 'Xử lý ngay'}
                  <ArrowRight className="h-3 w-3" />
                </span>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-5 py-3 text-xs">
          <span className="text-[11px] text-slate-500">
            {isPlatformAdmin ? (
              <>
                Không gian:{' '}
                <strong className="text-slate-800">Quản trị Tổng thể Hệ thống</strong> • Vai trò:{' '}
                <strong className="text-[#2f6fed]">
                  {user.permissions?.roleLabelVi ?? user.role}
                </strong>
              </>
            ) : (
              <>
                Tổ chức: <strong className="text-slate-800">{user.tenantName}</strong> • Vai trò:{' '}
                <strong className="text-[#2f6fed]">
                  {user.permissions?.roleLabelVi ?? user.role}
                </strong>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
