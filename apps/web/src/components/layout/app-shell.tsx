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
  ShieldCheck,
  Crown,
  Menu,
  X,
  Plus,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { GoldenBellNotifications } from '@/components/ui/golden-bell-notifications';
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

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard, authOnly: true, rootOnly: false, moduleCode: 'MOD_DASHBOARD' },
  { href: '/cases', label: 'Hồ sơ Thẩm định', icon: FolderKanban, authOnly: true, rootOnly: false, moduleCode: 'MOD_CASES_7STAGE' },
  { href: '/comparables', label: 'Tài sản so sánh & GIS', icon: MapPinned, authOnly: true, rootOnly: false, moduleCode: 'MOD_COMP_GIS' },
  { href: '/certificates', label: 'Chứng thư & Pháp chế', icon: Award, authOnly: true, rootOnly: false, moduleCode: 'MOD_CERT_GOVERNANCE' },
  { href: '/root-admin', label: 'Quản trị Root Admin', icon: Crown, authOnly: true, rootOnly: true, moduleCode: '' },
  { href: '/verify', label: 'Tra cứu QR Chứng thư', icon: QrCode, authOnly: false, rootOnly: false, moduleCode: 'MOD_QR_VERIFY' },
  { href: '/faq', label: 'FAQ & Hỏi đáp', icon: HelpCircle, authOnly: false, rootOnly: false, moduleCode: 'MOD_FAQ_PORTAL' },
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
  const { user, hydrated, canCreateCase, isRootAdmin } = useRbac();
  const hydrateSession = useVnsgSessionStore((s) => s.hydrateSession);
  const logout = useVnsgSessionStore((s) => s.logout);
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeModuleCodes, setActiveModuleCodes] = useState<string[] | null>(null);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    vnsgApiRequest<Array<{ moduleCode: string; isEnabled: boolean }>>('/system-modules/active', {
      authenticated: false,
    })
      .then((mods) => setActiveModuleCodes(mods.filter((m) => m.isEnabled).map((m) => m.moduleCode)))
      .catch(() => setActiveModuleCodes(null));
  }, [pathname]);

  useEffect(() => {
    if (requireAuth && hydrated && !user) {
      router.replace('/');
    }
  }, [requireAuth, hydrated, user, router]);

  async function handleSignOut() {
    await logout();
    router.replace('/');
  }

  if (requireAuth && (!hydrated || !user)) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="vnsg-glass-card flex flex-col items-center gap-4 rounded-[28px] px-10 py-10 text-center">
          <BrandLogo href="" size="lg" />
          <div className="h-1.5 w-44 overflow-hidden rounded-full bg-slate-200/80">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-[#4f88f8] to-[#b68d4c]" />
          </div>
          <p className="text-xs font-semibold text-slate-500">
            Đang xác thực phiên phân quyền Zero-Trust...
          </p>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.rootOnly) return isRootAdmin;
    if (item.authOnly && !user) return false;
    if (!isRootAdmin && activeModuleCodes && item.moduleCode && !activeModuleCodes.includes(item.moduleCode)) {
      return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen p-2.5 sm:p-4 lg:p-6">
      <div className="vnsg-glass-shell mx-auto flex min-h-[calc(100vh-3rem)] max-w-[1620px] overflow-hidden rounded-[28px]">
        {/* Desktop Frosted Glass Sidebar */}
        <aside className="no-print hidden w-64 shrink-0 flex-col justify-between border-r border-white/75 bg-white/35 p-5 lg:flex">
          <div>
            <div className="pb-6">
              <BrandLogo href={user ? '/dashboard' : '/'} size="md" />
            </div>

            <nav aria-label="Điều hướng chính" className="space-y-1.5">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== '/' && pathname?.startsWith(`${item.href}/`));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => pulseStepTransition()}
                    className={`group relative flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[13px] transition-all ${
                      active
                        ? item.rootOnly
                          ? 'vnsg-slogan-badge font-extrabold'
                          : 'vnsg-glass-pill font-bold text-[#2f6fed]'
                        : item.rootOnly
                          ? 'font-bold text-[#8f6015] hover:bg-amber-50/75'
                          : 'font-medium text-slate-600 hover:bg-white/55 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <span
                        className={`absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full ${
                          item.rootOnly ? 'bg-[#c58e24]' : 'bg-[#2f6fed]'
                        }`}
                      />
                    )}
                    <Icon
                      className={`h-[18px] w-[18px] ${
                        item.rootOnly
                          ? 'text-[#c58e24]'
                          : active
                            ? 'text-[#2f6fed]'
                            : 'text-slate-400 group-hover:text-slate-700'
                      }`}
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="space-y-3 pt-6">
            <div className="rounded-2xl border border-white/80 bg-white/60 p-3.5 shadow-sm">
              <div className="flex items-center gap-2 text-[11px] font-bold text-[#1d4ed8]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>VNSG-Shield Core Active</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                AES-256-GCM • SHA-256 Audit Chain • WORM 10 năm (TT 30/2024)
              </p>
            </div>

            {user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200/80 bg-white/70 px-3.5 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50"
              >
                <LogOut className="h-4 w-4" />
                Đăng xuất an toàn
              </button>
            ) : (
              <Link
                href="/"
                className="vnsg-cobalt-btn flex w-full items-center justify-center rounded-2xl px-3.5 py-2.5 text-xs font-bold"
              >
                Đăng nhập hệ thống
              </Link>
            )}
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="vnsg-glass-shell relative z-10 flex w-72 flex-col justify-between p-5">
              <div>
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
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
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
              {user && (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white px-3 py-2.5 text-xs font-bold text-rose-700"
                >
                  <LogOut className="h-4 w-4" />
                  Đăng xuất
                </button>
              )}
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
                <div className="relative w-60 sm:w-80">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      onGlobalSearch(e.target.value);
                    }}
                    placeholder="Tìm mã hồ sơ, tài sản, khách hàng..."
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

            <div className="flex items-center gap-2.5">
              {headerAction}
              {!headerAction && user && canCreateCase && (
                <Link
                  href="/cases?new=1"
                  className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tạo hồ sơ mới
                </Link>
              )}

              {user && (
                <>
                  <GoldenBellNotifications />

                  <div className="vnsg-glass-pill flex items-center gap-2.5 rounded-full py-1 pl-1.5 pr-3.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#d9be8b]/60 bg-white/25 p-0.5 backdrop-blur-md">
                      <Image
                        src="/brand/logo-icon-64.png"
                        alt={user.fullName}
                        width={32}
                        height={32}
                        className="h-full w-full object-contain drop-shadow-[0_2px_6px_rgba(140,103,43,0.35)]"
                      />
                    </div>
                    <div className="hidden text-left leading-tight sm:block">
                      <p className="text-xs font-bold text-slate-900">{user.fullName}</p>
                      <p className="text-[10px] font-semibold text-[#8c672b]">
                        {user.permissions?.roleLabelVi ?? user.role}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
