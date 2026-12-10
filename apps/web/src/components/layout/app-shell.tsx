'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  FolderKanban,
  MapPinned,
  Award,
  QrCode,
  HelpCircle,
  LogOut,
  Search,
  Crown,
  Building2,
  UserRoundCog,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  FilePlus2,
  FileSpreadsheet,
  Boxes,
  ClipboardCheck,
  AlertTriangle,
  Users,
  ScrollText,
  History,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { GoldenBellNotifications } from '@/components/ui/golden-bell-notifications';
import { UserProfileModal } from '@/components/ui/user-profile-modal';
import { WorkChecklistModal } from '@/components/ui/work-checklist-modal';
import { useRbac, useVnsgSessionStore } from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
import { vnsgApiRequest } from '@/lib/api-client';

interface AppShellProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  requireAuth?: boolean;
  onGlobalSearch?: (query: string) => void;
  headerAction?: ReactNode;
}

interface NavItemSpec {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  scope: 'PUBLIC' | 'ORG_ONLY' | 'ORG_OWNER_ONLY' | 'PLATFORM_ADMIN' | 'ROOT_ONLY';
  moduleCode?: string;
}

const NAV_ITEMS: NavItemSpec[] = [
  // Platform Admin (ROOT_ADMIN & SUPER_ADMIN) — Tách biệt hoàn toàn khỏi nghiệp vụ thẩm định (Req 1b, 1c, 1d)
  { href: '/dashboard', label: 'Tổng quan Hệ thống', icon: LayoutDashboard, scope: 'PLATFORM_ADMIN' },
  { href: '/organizations', label: 'Quản trị Tổ chức', icon: Building2, scope: 'PLATFORM_ADMIN' },
  { href: '/asset-groups', label: 'Quản lý Nhóm Tài sản', icon: Boxes, scope: 'PLATFORM_ADMIN' },
  { href: '/admin-logs', label: 'Quản trị Log Người dùng', icon: ScrollText, scope: 'PLATFORM_ADMIN' },
  { href: '/root-admin', label: 'Quản trị Log Hệ thống & Phân hệ', icon: Crown, scope: 'ROOT_ONLY' },

  // Organization Users (Giám đốc, Phó GĐ, QA/QC, TĐV, Chuyên viên, CS, Ngân hàng) — Quy hoạch menu khoa học (Req 2c, 2e, 2f)
  { href: '/dashboard', label: 'Tổng quan Tổ chức', icon: LayoutDashboard, scope: 'ORG_ONLY', moduleCode: 'MOD_DASHBOARD' },
  { href: '/cases', label: 'Quản lý Hồ sơ Thẩm định', icon: FolderKanban, scope: 'ORG_ONLY', moduleCode: 'MOD_CASES_7STAGE' },
  { href: '/comparables', label: 'Tài sản So sánh & GIS', icon: MapPinned, scope: 'ORG_ONLY', moduleCode: 'MOD_COMP_GIS' },
  { href: '/templates', label: 'Thư viện Mẫu biểu & Chứng thư', icon: FileSpreadsheet, scope: 'ORG_ONLY' },
  { href: '/asset-groups', label: 'Danh mục Nhóm Tài sản', icon: Boxes, scope: 'ORG_ONLY' },
  { href: '/certificates', label: 'Chứng thư & Pháp chế', icon: Award, scope: 'ORG_ONLY', moduleCode: 'MOD_CERT_GOVERNANCE' },
  { href: '/staff', label: 'Nhân sự Tổ chức', icon: Users, scope: 'ORG_OWNER_ONLY' },
  { href: '/case-logs', label: 'Nhật ký Hồ sơ', icon: History, scope: 'ORG_ONLY' },

  // Cổng tra cứu & Hỏi đáp công khai
  { href: '/verify', label: 'Tra cứu QR Chứng thư', icon: QrCode, scope: 'PUBLIC', moduleCode: 'MOD_QR_VERIFY' },
  { href: '/faq', label: 'FAQ & Hỏi đáp', icon: HelpCircle, scope: 'PUBLIC', moduleCode: 'MOD_FAQ_PORTAL' },
];

export function AppShell({
  children,
  title,
  subtitle,
  requireAuth = true,
  onGlobalSearch,
  headerAction,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, hydrated, canCreateCase, isRootAdmin, isPlatformAdmin, isOrgOwner } = useRbac();
  const hydrateSession = useVnsgSessionStore((s) => s.hydrateSession);
  const logout = useVnsgSessionStore((s) => s.logout);
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);
  const splashOpen = useUiTransitionStore((s) => s.splashOpen);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [workChecklistOpen, setWorkChecklistOpen] = useState(false);
  const [workTaskCount, setWorkTaskCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeModuleCodes, setActiveModuleCodes] = useState<string[] | null>(null);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    vnsgApiRequest<Array<{ moduleCode: string; isEnabled: boolean }>>('/system-modules/active', {
      authenticated: false,
      suppressGlobalProgress: true,
    })
      .then((mods) => setActiveModuleCodes(mods.filter((m) => m.isEnabled).map((m) => m.moduleCode)))
      .catch(() => setActiveModuleCodes(null));
  }, [pathname]);

  useEffect(() => {
    if (requireAuth && hydrated && !user) {
      router.replace('/');
    }
  }, [requireAuth, hydrated, user, router]);

  useEffect(() => {
    if (!requireAuth || !hydrated || !user || splashOpen) return;
    if (typeof window === 'undefined') return;
    const key = `vnsg_work_checklist_shown_${user.id}`;
    if (!window.sessionStorage.getItem(key)) {
      window.sessionStorage.setItem(key, '1');
      setWorkChecklistOpen(true);
    }
  }, [requireAuth, hydrated, user, splashOpen]);

  async function handleConfirmSignOut() {
    setSigningOut(true);
    try {
      if (typeof window !== 'undefined' && user) {
        window.sessionStorage.removeItem(`vnsg_work_checklist_shown_${user.id}`);
      }
      pulseStepTransition();
      await logout();
      setLogoutConfirmOpen(false);
      router.replace('/');
    } finally {
      setSigningOut(false);
    }
  }

  if (requireAuth && (!hydrated || !user)) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-6">
        <div
          aria-hidden="true"
          className="vnsg-trong-dong-layer vnsg-trong-dong-backdrop-workspace pointer-events-none absolute inset-0 z-0 select-none"
        />
        <div className="vnsg-glass-card relative z-10 flex flex-col items-center gap-4 rounded-[28px] px-10 py-10 text-center">
          <BrandLogo href="" size="lg" />
          <div className="h-1.5 w-44 overflow-hidden rounded-full bg-slate-200/80">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-[#c7932e] to-[#2f6fed]" />
          </div>
          <p className="text-xs font-semibold text-slate-500">
            Đang xác thực phiên làm việc bảo mật...
          </p>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.scope === 'ROOT_ONLY') return isRootAdmin;
    if (item.scope === 'PLATFORM_ADMIN') return isPlatformAdmin;
    if (item.scope === 'ORG_OWNER_ONLY') return Boolean(user && !isPlatformAdmin && isOrgOwner);
    if (item.scope === 'ORG_ONLY') {
      if (!user || isPlatformAdmin) return false;
      if (activeModuleCodes && item.moduleCode && !activeModuleCodes.includes(item.moduleCode)) {
        return false;
      }
      return true;
    }
    // PUBLIC
    if (!isRootAdmin && activeModuleCodes && item.moduleCode && !activeModuleCodes.includes(item.moduleCode)) {
      return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen p-2.5 sm:p-4 lg:p-5">
      <div className="vnsg-glass-shell mx-auto flex min-h-[calc(100vh-2.5rem)] max-w-[1680px] overflow-hidden rounded-[28px]">
        {/* Desktop Collapsible Frosted Glass Sidebar */}
        <aside
          className={`no-print hidden shrink-0 flex-col border-r border-white/75 bg-white/35 transition-all duration-200 lg:flex ${
            sidebarCollapsed ? 'w-[82px] items-center px-2.5 py-4' : 'w-64 p-4'
          }`}
        >
          <div
            className={`flex w-full items-center pb-5 ${
              sidebarCollapsed ? 'flex-col gap-3' : 'justify-between gap-2'
            }`}
          >
            {sidebarCollapsed ? (
              <Link
                href={user ? '/dashboard' : '/'}
                title="ĐỊNH GIÁ — Tự Động Toàn Trình"
                className="flex h-11 w-11 items-center justify-center"
              >
                <Image
                  src="/brand/logo-icon-192.png"
                  alt="ĐỊNH GIÁ"
                  width={44}
                  height={44}
                  className="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(180,124,24,0.44)]"
                />
              </Link>
            ) : (
              <BrandLogo href={user ? '/dashboard' : '/'} size="sm" />
            )}

            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={sidebarCollapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
              aria-label={sidebarCollapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
              className="vnsg-glass-pill inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:text-[#2f6fed]"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav aria-label="Điều hướng chính" className="w-full flex-1 space-y-1.5">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const isRootItem = item.scope === 'ROOT_ONLY';
              const active =
                pathname === item.href ||
                (item.href !== '/' && pathname?.startsWith(`${item.href}/`));
              return (
                <Link
                  key={`${item.scope}-${item.href}`}
                  href={item.href}
                  title={item.label}
                  onClick={() => pulseStepTransition()}
                  className={`group relative flex items-center rounded-2xl text-[13px] transition-all ${
                    sidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3.5 py-2.5'
                  } ${
                    active
                      ? isRootItem
                        ? 'vnsg-slogan-badge font-extrabold'
                        : 'vnsg-glass-pill font-bold text-[#2f6fed]'
                      : isRootItem
                        ? 'font-bold text-[#8f6015] hover:bg-amber-50/75'
                        : 'font-medium text-slate-600 hover:bg-white/55 hover:text-slate-900'
                  }`}
                >
                  {active && !sidebarCollapsed && (
                    <span
                      className={`absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full ${
                        isRootItem ? 'bg-[#c58e24]' : 'bg-[#2f6fed]'
                      }`}
                    />
                  )}
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isRootItem
                        ? 'text-[#c58e24]'
                        : active
                          ? 'text-[#2f6fed]'
                          : 'text-slate-400 group-hover:text-slate-700'
                    }`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>

          {!user && !sidebarCollapsed && (
            <div className="w-full pt-4">
              <Link
                href="/"
                className="vnsg-cobalt-btn flex w-full items-center justify-center rounded-2xl px-3.5 py-2.5 text-xs font-bold"
              >
                Đăng nhập hệ thống
              </Link>
            </div>
          )}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="vnsg-glass-shell relative z-10 flex w-72 flex-col p-5">
              <div className="flex items-center justify-between pb-5">
                <BrandLogo href={user ? '/dashboard' : '/'} size="sm" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl bg-white/80 p-1.5 text-slate-600"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="space-y-1.5">
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    (item.href !== '/' && pathname?.startsWith(`${item.href}/`));
                  return (
                    <Link
                      key={`mob-${item.scope}-${item.href}`}
                      href={item.href}
                      onClick={() => {
                        pulseStepTransition();
                        setMobileMenuOpen(false);
                      }}
                      className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm ${
                        active
                          ? 'bg-white font-bold text-[#2f6fed] shadow-sm'
                          : 'font-medium text-slate-700'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        {/* Main Workspace Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Floating Glass Bar */}
          <header className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-white/75 bg-white/30 px-4 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="vnsg-glass-pill rounded-xl p-2 text-slate-700 lg:hidden"
                aria-label="Mở menu"
              >
                <Menu className="h-5 w-5" />
              </button>

              {onGlobalSearch ? (
                <div className="relative w-56 sm:w-80">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      onGlobalSearch(e.target.value);
                    }}
                    placeholder={
                      isPlatformAdmin
                        ? 'Tìm tổ chức, mã số thuế, nhóm tài sản...'
                        : 'Tìm mã hồ sơ, tên tài sản, khách hàng...'
                    }
                    className="vnsg-glass-pill w-full rounded-full py-2 pl-10 pr-4 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2f6fed]/30"
                  />
                </div>
              ) : (
                <div>
                  {title && (
                    <h1 className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                      {title}
                    </h1>
                  )}
                  {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {headerAction}
              {/* Nút Khởi tạo Hồ sơ duy nhất trên thanh tiêu đề (chỉ dành cho User Tổ chức có quyền, ẩn với Admin tổng thể) */}
              {user && canCreateCase && (
                <Link
                  href="/cases?new=1"
                  onClick={() => pulseStepTransition()}
                  className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold sm:px-4"
                >
                  <FilePlus2 className="h-3.5 w-3.5 stroke-[2.4]" />
                  Khởi tạo Hồ sơ
                </Link>
              )}

              {user && (
                <div className="flex items-center gap-2">
                  {/* 0. Lối tắt Checklist Công việc / Nhật ký Realtime 24h */}
                  <button
                    type="button"
                    onClick={() => setWorkChecklistOpen(true)}
                    title={
                      isPlatformAdmin
                        ? 'Mở nhanh Nhật ký Hoạt động Realtime 24h'
                        : 'Mở nhanh Checklist công việc cần làm & cảnh báo hồ sơ SLA'
                    }
                    aria-label={
                      isPlatformAdmin
                        ? 'Mở nhanh Nhật ký Hoạt động 24h'
                        : 'Mở nhanh Checklist công việc'
                    }
                    className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-emerald-300/90 bg-gradient-to-br from-emerald-50 to-white text-emerald-700 shadow-sm transition hover:scale-105 hover:border-emerald-500"
                  >
                    <ClipboardCheck className="h-4 w-4 stroke-[2.3]" />
                    {workTaskCount > 0 && (
                      <span className="absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center rounded-full border border-white bg-emerald-600 px-1 py-0.5 font-mono text-[9px] font-black leading-none text-white shadow-sm">
                        {workTaskCount > 99 ? '99+' : workTaskCount}
                      </span>
                    )}
                  </button>

                  {/* 1. Chuông Vàng Thông báo */}
                  <GoldenBellNotifications />

                  {/* 2. Icon User nổi bật */}
                  <button
                    type="button"
                    onClick={() => setProfileModalOpen(true)}
                    title={`Tài khoản: ${user.fullName} — Bấm để sửa thông tin & đổi mật khẩu`}
                    aria-label="Chỉnh sửa thông tin tài khoản và đổi mật khẩu"
                    className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#6ea2ff]/80 bg-gradient-to-br from-[#4f88f8] to-[#255ed6] text-white shadow-[0_6px_16px_-6px_rgba(43,104,230,0.7)] transition hover:scale-105 hover:brightness-105"
                  >
                    <UserRoundCog className="h-4 w-4 stroke-[2.3]" />
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-400" />
                  </button>

                  {/* 3. Icon Logout nổi bật */}
                  <button
                    type="button"
                    onClick={() => setLogoutConfirmOpen(true)}
                    title="Đăng xuất an toàn"
                    aria-label="Đăng xuất an toàn"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-rose-300/90 bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-[0_6px_16px_-6px_rgba(225,29,72,0.65)] transition hover:scale-105 hover:brightness-105"
                  >
                    <LogOut className="h-4 w-4 stroke-[2.3]" />
                  </button>
                </div>
              )}
            </div>
          </header>

          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-gradient-to-br from-[#fdfbf5]/55 via-[#f6f8fc]/45 to-[#f1f5fb]/55">
            <div
              aria-hidden="true"
              className="vnsg-trong-dong-layer vnsg-trong-dong-backdrop-workspace pointer-events-none absolute inset-0 z-0 select-none"
            />
            <main className="relative z-10 flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
          </div>
        </div>
      </div>

      {/* Modal Chỉnh sửa Thông tin Cá nhân & Đổi Mật khẩu */}
      <UserProfileModal open={profileModalOpen} onClose={() => setProfileModalOpen(false)} />

      {/* Popup Checklist Công việc (User Tổ chức) hoặc Nhật ký Realtime 24h (Quản trị Hệ thống) */}
      <WorkChecklistModal
        open={workChecklistOpen}
        onClose={() => setWorkChecklistOpen(false)}
        onCountChange={setWorkTaskCount}
      />

      {/* Popup Xác nhận Đăng xuất hệ thống */}
      {logoutConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
          className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
        >
          <div className="vnsg-glass-shell w-full max-w-md overflow-hidden rounded-[26px] border border-rose-200/80 bg-white/95 p-6 shadow-[0_28px_60px_-14px_rgba(15,23,42,0.35)]">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <h2 id="logout-confirm-title" className="text-base font-black text-slate-900">
                  Xác nhận đăng xuất hệ thống?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Bạn có chắc chắn muốn thoát khỏi phiên làm việc của tài khoản{' '}
                  <strong className="text-slate-900">{user?.fullName}</strong> (
                  {isPlatformAdmin ? 'Quản trị Tổng thể Hệ thống' : user?.tenantName})? Phiên đăng
                  nhập sẽ được thu hồi an toàn ngay lập tức.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => setLogoutConfirmOpen(false)}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
              >
                Ở lại làm việc
              </button>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleConfirmSignOut()}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-600 to-rose-700 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" />
                {signingOut ? 'Đang thoát...' : 'Chắc chắn đăng xuất'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
