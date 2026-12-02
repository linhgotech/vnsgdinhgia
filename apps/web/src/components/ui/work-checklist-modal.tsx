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
  RefreshCw,
} from 'lucide-react';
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
  const { user } = useRbac();
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [notifications, setNotifications] = useState<NotificationItemDto[]>([]);
  const [bottlenecks, setBottlenecks] = useState<BottleneckItem[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'URGENT' | 'UPCOMING'>('ALL');
  const [loading, setLoading] = useState(false);

  const loadTasks = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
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
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void loadTasks();
  }, [user, loadTasks]);

  useEffect(() => {
    if (open) {
      void loadTasks();
    }
  }, [open, loadTasks]);

  const unifiedTasks = useMemo(() => {
    const items: Array<{
      id: string;
      urgency: 'BREACHED' | 'WARNING' | 'ACTION';
      title: string;
      subtitle: string;
      badge: string;
      targetUrl: string;
      notifId?: string;
    }> = [];

    for (const b of bottlenecks) {
      items.push({
        id: `sla-${b.caseId}`,
        urgency: b.slaState === 'BREACHED' ? 'BREACHED' : 'WARNING',
        title: `${b.caseCode} — ${b.assetName}`,
        subtitle: b.reason,
        badge:
          b.slaState === 'BREACHED'
            ? 'QUÁ HẠN SLA'
            : b.slaState === 'WARNING'
              ? 'SẮP ĐẾN HẠN'
              : 'ĐIỂM NGHẼN PHÁP LÝ',
        targetUrl: `/cases/${b.caseId}`,
      });
    }

    for (const n of notifications) {
      if (n.isRead && n.source === 'PERSISTED') continue;
      items.push({
        id: `notif-${n.id}`,
        urgency: n.severity === 'WARNING' ? 'WARNING' : 'ACTION',
        title: n.title,
        subtitle: n.message,
        badge: n.source === 'LIVE_TASK' ? 'VIỆC CẦN LÀM NGAY' : 'THÔNG BÁO MỚI',
        targetUrl: n.targetUrl || '/dashboard',
        notifId: n.id,
      });
    }

    return items;
  }, [bottlenecks, notifications]);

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
    return unifiedTasks;
  }, [unifiedTasks, filter]);

  function handleNavigate(task: (typeof unifiedTasks)[number]) {
    onClose();
    pulseStepTransition();
    if (task.notifId) {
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
              <ClipboardCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 id="work-checklist-title" className="text-base font-black text-slate-900">
                Checklist Công việc &amp; Cảnh báo SLA của bạn
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Đồng bộ trực tiếp với Chuông Vàng • Bấm vào bất kỳ đầu việc nào để điều hướng thẳng
                tới bước đang chờ xử lý.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng checklist công việc"
            className="rounded-xl bg-white/80 p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary Filter Pills */}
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
          </div>

          <button
            type="button"
            onClick={() => void loadTasks()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:text-[#2f6fed]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Đồng bộ
          </button>
        </div>

        {/* Task List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
          {loading && unifiedTasks.length === 0 ? (
            <div className="py-10 text-center text-xs font-semibold text-slate-400">
              Đang đồng bộ danh sách công việc &amp; trạng thái SLA...
            </div>
          ) : visibleTasks.length === 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-8 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
              <p className="text-sm font-extrabold text-emerald-900">
                Tuyệt vời! Bạn không có hồ sơ quá hạn hay đầu việc tồn đọng nào.
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                Bạn có thể mở lại bảng này bất cứ lúc nào bằng biểu tượng Checklist cạnh Chuông Vàng.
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
                  {task.urgency === 'BREACHED' ? (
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
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 self-center rounded-full bg-white/90 px-3 py-1.5 text-[11px] font-bold text-[#2f6fed] shadow-sm transition group-hover:bg-[#2f6fed] group-hover:text-white">
                  Xử lý ngay
                  <ArrowRight className="h-3 w-3" />
                </span>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-5 py-3 text-xs">
          <span className="text-[11px] text-slate-500">
            Tổ chức: <strong className="text-slate-800">{user.tenantName}</strong> • Vai trò:{' '}
            <strong className="text-[#2f6fed]">{user.permissions?.roleLabelVi ?? user.role}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Để sau
          </button>
        </div>
      </div>
    </div>
  );
}
