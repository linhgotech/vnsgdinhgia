'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCheck,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Clock,
  Activity,
} from 'lucide-react';
import { useRbac } from '@/hooks/use-rbac';
import { vnsgApiRequest } from '@/lib/api-client';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';

export interface NotificationItemDto {
  id: string;
  source: 'PERSISTED' | 'LIVE_TASK' | 'ADMIN_USER_LOG' | 'ADMIN_SYSTEM_LOG';
  caseId: string | null;
  category: string;
  severity: string;
  title: string;
  message: string;
  targetUrl: string;
  isRead: boolean;
  createdAt: string;
}

interface NotificationFeedDto {
  unreadCount: number;
  items: NotificationItemDto[];
}

export function GoldenBellNotifications() {
  const router = useRouter();
  const { isPlatformAdmin, isRootAdmin } = useRbac();
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'USER_LOG' | 'SYSTEM_LOG'>('ALL');
  const [feed, setFeed] = useState<NotificationFeedDto>({ unreadCount: 0, items: [] });
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await vnsgApiRequest<NotificationFeedDto>('/notifications', {
        suppressGlobalProgress: true,
      });
      setFeed(res);
    } catch {
      // Giữ trạng thái hiện tại nếu tạm mất kết nối
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchNotifications();
    const timer = window.setInterval(
      () => {
        void fetchNotifications();
      },
      isPlatformAdmin ? 20_000 : 30_000,
    );
    return () => window.clearInterval(timer);
  }, [fetchNotifications, isPlatformAdmin]);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  async function handleSelectItem(item: NotificationItemDto) {
    setOpen(false);
    pulseStepTransition();
    if (!item.isRead && !isPlatformAdmin) {
      setFeed((prev) => ({
        unreadCount: Math.max(0, prev.unreadCount - 1),
        items: prev.items.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)),
      }));
      void vnsgApiRequest(`/notifications/${encodeURIComponent(item.id)}/read`, {
        method: 'PATCH',
        suppressGlobalProgress: true,
      }).catch(() => undefined);
    }
    router.push(item.targetUrl || '/dashboard');
  }

  async function handleMarkAllRead() {
    setFeed((prev) => ({
      unreadCount: 0,
      items: prev.items.map((x) => ({ ...x, isRead: true })),
    }));
    await vnsgApiRequest('/notifications/read-all', {
      method: 'PATCH',
      suppressGlobalProgress: true,
    }).catch(() => undefined);
  }

  const visibleItems = feed.items.filter((i) => {
    if (filter === 'UNREAD') return !i.isRead;
    if (filter === 'USER_LOG') return i.source === 'ADMIN_USER_LOG';
    if (filter === 'SYSTEM_LOG') return i.source === 'ADMIN_SYSTEM_LOG';
    return true;
  });

  const bellTitle = isPlatformAdmin
    ? isRootAdmin
      ? 'Chuông Vàng Nhật ký Realtime 24h (Người dùng & Hệ thống)'
      : 'Chuông Vàng Nhật ký Hoạt động Người dùng 24h'
    : 'Chuông Vàng Thông báo Tác vụ & Hồ sơ chờ xử lý';

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          if (!open) void fetchNotifications();
        }}
        title={bellTitle}
        aria-label={bellTitle}
        className={`vnsg-golden-bell relative inline-flex h-9 w-9 items-center justify-center rounded-full transition hover:scale-105 ${
          feed.unreadCount > 0 ? 'vnsg-golden-bell-active' : ''
        }`}
      >
        <Bell className="h-4 w-4 fill-[#b67d19]/30 stroke-[2.3]" />
        {feed.unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center rounded-full border border-white bg-rose-600 px-1 py-0.5 font-mono text-[9px] font-black leading-none text-white shadow-sm">
            {feed.unreadCount > 99 ? '99+' : feed.unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-[80] bg-slate-900/20 backdrop-blur-[1px] sm:hidden"
            onClick={() => setOpen(false)}
          />
          <div className="vnsg-glass-shell fixed left-3 right-3 top-[74px] z-[90] w-auto overflow-hidden rounded-[24px] border border-[#e3c683]/85 bg-white/95 shadow-[0_24px_56px_-14px_rgba(15,23,42,0.28)] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2.5 sm:w-[390px]">
            <div className="flex items-center justify-between border-b border-amber-100 bg-gradient-to-r from-[#fff9ea] to-white px-4 py-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#7a5010]">
                  {isPlatformAdmin ? (
                    <Activity className="h-3.5 w-3.5 text-[#c58e24]" />
                  ) : (
                    <Bell className="h-3.5 w-3.5 text-[#c58e24]" />
                  )}
                  {isPlatformAdmin
                    ? isRootAdmin
                      ? 'Nhật ký Realtime 24h (User & Hệ thống)'
                      : 'Nhật ký Hoạt động Người dùng 24h'
                    : 'Thông báo Nghiệp vụ & Hồ sơ'}
                </p>
                <p className="text-[10px] text-slate-500">
                  {isPlatformAdmin
                    ? 'Cập nhật tự động 24 giờ gần nhất theo phân quyền giám sát'
                    : 'Bấm vào tác vụ để điều hướng thẳng đến nơi đang chờ xử lý'}
                </p>
              </div>
              {!isPlatformAdmin && feed.unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-100/80 px-2.5 py-1 text-[10px] font-bold text-[#7a5010] hover:bg-amber-200/80"
                >
                  <CheckCheck className="h-3 w-3" />
                  Đã đọc hết
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 px-3 py-2 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setFilter('ALL')}
                className={`rounded-full px-3 py-1 transition ${
                  filter === 'ALL' ? 'bg-[#2f6fed] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Tất cả ({feed.items.length})
              </button>
              {isPlatformAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={() => setFilter('USER_LOG')}
                    className={`rounded-full px-3 py-1 transition ${
                      filter === 'USER_LOG'
                        ? 'bg-[#c58e24] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Log Người dùng ({feed.items.filter((i) => i.source === 'ADMIN_USER_LOG').length})
                  </button>
                  {isRootAdmin && (
                    <button
                      type="button"
                      onClick={() => setFilter('SYSTEM_LOG')}
                      className={`rounded-full px-3 py-1 transition ${
                        filter === 'SYSTEM_LOG'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Log Hệ thống ({feed.items.filter((i) => i.source === 'ADMIN_SYSTEM_LOG').length})
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setFilter('UNREAD')}
                  className={`rounded-full px-3 py-1 transition ${
                    filter === 'UNREAD'
                      ? 'bg-[#c58e24] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Chờ xử lý ({feed.unreadCount})
                </button>
              )}
            </div>

            <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {loading && feed.items.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Đang đồng bộ dữ liệu...
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  <CheckCircle2 className="mx-auto mb-1.5 h-6 w-6 text-emerald-500" />
                  {isPlatformAdmin
                    ? 'Không có sự kiện nhật ký nào trong 24 giờ qua.'
                    : 'Không có thông báo tác vụ nào chưa xử lý.'}
                </div>
              ) : (
                visibleItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleSelectItem(item)}
                    className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-amber-50/60 ${
                      !item.isRead ? 'bg-[#fffcf2]' : 'bg-white'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                        item.severity === 'WARNING'
                          ? 'bg-rose-100 text-rose-700'
                          : item.severity === 'SUCCESS'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-[#8f6015]'
                      }`}
                    >
                      {item.severity === 'WARNING' ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : item.severity === 'SUCCESS' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : item.source === 'LIVE_TASK' ? (
                        <Clock className="h-3.5 w-3.5" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold text-slate-900">{item.title}</p>
                        {!item.isRead && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#d69c2c]" />
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-600">
                        {item.message}
                      </p>
                      <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-slate-400">
                        <span>{new Date(item.createdAt).toLocaleString('vi-VN')}</span>
                        <span className="inline-flex items-center gap-0.5 text-[#2f6fed]">
                          {isPlatformAdmin ? 'Xem nhật ký' : 'Mở xử lý'}{' '}
                          <ArrowRight className="h-2.5 w-2.5" />
                        </span>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
