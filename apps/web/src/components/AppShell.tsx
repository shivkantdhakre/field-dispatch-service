'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { toast } from 'sonner';
import {
  Bell,
  Briefcase,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { LATE_ALERTS_CHANGED_EVENT } from '@/lib/alerts-events';
import type { PaginatedLateAlertsResponse, SafeUser } from '@/lib/types';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  label: string;
  matchPrefix: string;
  Icon: typeof LayoutDashboard;
  isAlerts?: boolean;
}

const DISPATCHER_NAV: NavItem[] = [
  {
    href: '/dashboard',
    label: 'Dashboard',
    matchPrefix: '/dashboard',
    Icon: LayoutDashboard,
  },
  {
    href: '/jobs',
    label: 'All Jobs',
    matchPrefix: '/jobs',
    Icon: Briefcase,
  },
  {
    href: '/technicians',
    label: 'Technicians',
    matchPrefix: '/technicians',
    Icon: Users,
  },
  {
    href: '/bulk-dispatch',
    label: 'Bulk Dispatch',
    matchPrefix: '/bulk-dispatch',
    Icon: Layers,
  },
  {
    href: '/alerts',
    label: 'Alerts',
    matchPrefix: '/alerts',
    Icon: Bell,
    isAlerts: true,
  },
];

const TECHNICIAN_NAV: NavItem[] = [
  {
    href: '/dashboard',
    label: 'Dashboard',
    matchPrefix: '/dashboard',
    Icon: LayoutDashboard,
  },
  {
    href: '/my-jobs',
    label: 'My Jobs',
    matchPrefix: '/my-jobs',
    Icon: ClipboardCheck,
  },
];

const ROUTE_TITLES: Array<{ match: (path: string) => boolean; title: string }> = [
  { match: (p) => p === '/dashboard', title: 'Operations Overview' },
  { match: (p) => p === '/jobs/new', title: 'Create Service Job' },
  { match: (p) => p.endsWith('/edit'), title: 'Edit Service Job' },
  { match: (p) => p.startsWith('/jobs/'), title: 'Job Workspace' },
  { match: (p) => p === '/jobs', title: 'Dispatch Queue' },
  { match: (p) => p === '/technicians', title: 'Field Technicians' },
  { match: (p) => p === '/bulk-dispatch', title: 'Bulk Dispatch' },
  { match: (p) => p === '/alerts', title: 'Late Alerts' },
  { match: (p) => p === '/my-jobs', title: 'Assigned Schedule' },
];

function userInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'U';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.href === '/jobs') {
    return pathname === '/jobs' || pathname.startsWith('/jobs/');
  }
  return (
    pathname === item.matchPrefix ||
    pathname.startsWith(`${item.matchPrefix}/`)
  );
}

export function AppShell({
  user,
  children,
}: {
  user: SafeUser;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [lateAlertCount, setLateAlertCount] = useState<number>(0);

  const isDispatcher = user.role === 'DISPATCHER';
  const navItems = isDispatcher ? DISPATCHER_NAV : TECHNICIAN_NAV;

  const pageTitle = useMemo(() => {
    const found = ROUTE_TITLES.find((entry) => entry.match(pathname));
    return found?.title ?? 'Field Operations';
  }, [pathname]);

  const badgeAbortRef = useRef<AbortController | null>(null);

  const fetchLateAlertCount = useCallback(async () => {
    if (!isDispatcher) return;
    badgeAbortRef.current?.abort();
    const controller = new AbortController();
    badgeAbortRef.current = controller;

    try {
      const response = await fetch('/api/late-alerts?page=1&pageSize=1', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) return;
      const body = (await response.json()) as PaginatedLateAlertsResponse;
      if (typeof body?.meta?.total === 'number') {
        setLateAlertCount(body.meta.total);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        // Ignore transient badge refresh errors silently
      }
    }
  }, [isDispatcher]);

  useEffect(() => {
    if (!isDispatcher) return;
    void fetchLateAlertCount();

    const handleChanged = () => {
      void fetchLateAlertCount();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchLateAlertCount();
      }
    };

    window.addEventListener(LATE_ALERTS_CHANGED_EVENT, handleChanged);
    window.addEventListener('focus', handleChanged);
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = window.setInterval(() => {
      void fetchLateAlertCount();
    }, 45_000);

    return () => {
      badgeAbortRef.current?.abort();
      window.removeEventListener(LATE_ALERTS_CHANGED_EVENT, handleChanged);
      window.removeEventListener('focus', handleChanged);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(interval);
    };
  }, [fetchLateAlertCount, isDispatcher]);

  const handleSignOut = async () => {
    setIsLoggingOut(true);
    toast.dismiss();
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      toast.dismiss();
      router.push('/login');
      router.refresh();
    }
  };

  const renderNavLinks = (closeOnSelect: boolean) => (
    <div className="space-y-1">
      {navItems.map((item) => {
        const active = isNavItemActive(pathname, item);
        const Icon = item.Icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => {
              if (closeOnSelect) setMobileMenuOpen(false);
            }}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'group flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              active
                ? 'bg-[#1A2942] text-white shadow-xs ring-1 ring-[#2B436B]'
                : 'text-[#CBD5E1] hover:bg-[#162238] hover:text-white',
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Icon
                className={cn(
                  'h-4 w-4 shrink-0 transition-colors',
                  active
                    ? 'text-[#38BDF8]'
                    : 'text-[#94A3B8] group-hover:text-[#CBD5E1]',
                )}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </span>

            {item.isAlerts ? (
              <span
                data-testid="alerts-nav-badge"
                className={cn(
                  'tabular-nums inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-semibold',
                  lateAlertCount > 0
                    ? 'bg-[#DC2626] text-white'
                    : 'bg-[#1E293B] text-[#94A3B8]',
                )}
              >
                {lateAlertCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F6F9] text-[#0F172A]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#0E1726] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-overlay"
      >
        Skip to main content
      </a>

      {/* Desktop Navigation Rail */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-60 lg:flex-col lg:border-r lg:border-[#1B2942] lg:bg-[#0E1726]">
        <div className="flex h-14 items-center gap-2.5 border-b border-[#1B2942] px-4">
          <Link
            href="/dashboard"
            className="flex min-w-0 items-center gap-2.5 rounded-md py-1 focus-visible:outline-white"
          >
            <BrandMark size="sm" />
            <div className="min-w-0">
              <span className="block truncate text-sm font-bold tracking-tight text-white">
                Field Dispatch
              </span>
            </div>
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto px-3 py-4"
        >
          {renderNavLinks(false)}
        </nav>

        <div className="border-t border-[#1B2942] p-3">
          <div className="rounded-lg bg-[#142034] px-3 py-2.5 text-xs text-[#CBD5E1]">
            <div className="flex items-center gap-2 font-semibold text-white">
              {isDispatcher ? (
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]"
                  aria-hidden="true"
                />
              ) : (
                <Wrench
                  className="h-3.5 w-3.5 shrink-0 text-[#2DD4BF]"
                  aria-hidden="true"
                />
              )}
              <span>
                {isDispatcher ? 'Dispatch Console' : 'Field Workspace'}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Conflict-safe scheduling</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#DCE2EA] bg-[#F7F8FA]/92 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE2EA] bg-white px-2.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] lg:hidden"
            >
              <Menu className="h-4 w-4 text-[#475569]" aria-hidden="true" />
              <span>Menu</span>
            </button>

            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold',
                  isDispatcher
                    ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]',
                )}
              >
                {isDispatcher ? 'Dispatcher' : 'Technician'}
              </span>
              <span className="hidden truncate text-xs font-medium text-[#64748B] sm:inline">
                {pageTitle}
              </span>
            </div>
          </div>

          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-haspopup="menu"
                className="fsd-interactive-btn inline-flex h-9 items-center gap-2 rounded-lg border border-[#DCE2EA] bg-white pr-2.5 pl-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#B8C4D4] hover:bg-[#F8FAFC]"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#0E1726] text-[10px] font-bold text-white">
                  {userInitials(user.name)}
                </span>
                <span className="max-w-[140px] truncate sm:max-w-[200px]">
                  {user.name}
                </span>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                  aria-hidden="true"
                />
              </button>
            </DropdownMenu.Trigger>

            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="shadow-popover z-50 w-60 rounded-xl border border-[#DCE2EA] bg-white p-1.5 focus:outline-none"
              >
                <div className="border-b border-[#E2E8F0] px-2.5 py-2">
                  <p className="truncate text-xs font-bold text-[#0F172A]">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-[#64748B]">{user.email}</p>
                </div>

                <div className="pt-1">
                  <DropdownMenu.Item
                    disabled={isLoggingOut}
                    onSelect={() => void handleSignOut()}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#B91C1C] outline-none select-none data-[highlighted]:bg-[#FEF2F2] data-[disabled]:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{isLoggingOut ? 'Signing out…' : 'Sign out'}</span>
                  </DropdownMenu.Item>
                </div>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </header>

        <main
          id="main-content"
          className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8"
        >
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>

      {/* Mobile Navigation Drawer (<lg) */}
      <Dialog.Root open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0E1726]/55 backdrop-blur-[2px] lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-[#1B2942] bg-[#0E1726] p-4 shadow-overlay overscroll-contain focus:outline-none lg:hidden"
          >
            <Dialog.Title className="sr-only">
              Primary navigation drawer
            </Dialog.Title>
            <div className="flex items-center justify-between border-b border-[#1B2942] pb-3.5">
              <div className="flex items-center gap-2.5">
                <BrandMark size="sm" />
                <span className="text-sm font-bold text-white">
                  Field Dispatch
                </span>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#263B59] text-[#CBD5E1] hover:bg-[#162238] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <nav aria-label="Primary navigation" className="mt-4 flex-1 overflow-y-auto">
              {renderNavLinks(true)}
            </nav>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
