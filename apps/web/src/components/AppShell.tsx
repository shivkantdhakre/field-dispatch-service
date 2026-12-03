'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Briefcase,
  ChevronDown,
  ClipboardCheck,
  Command as CommandIcon,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandMark } from '@/components/BrandMark';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import { LATE_ALERTS_CHANGED_EVENT } from '@/lib/alerts-events';
import { getUserInitials } from '@/lib/format';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
import type { PaginatedLateAlertsResponse, SafeUser } from '@/lib/types';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  matches: (pathname: string) => boolean;
  showAlertBadge?: boolean;
}

const DISPATCHER_NAV: NavItem[] = [
  {
    label: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
    matches: (p) => p === '/dashboard',
  },
  {
    label: 'All Jobs',
    href: '/jobs',
    icon: Briefcase,
    matches: (p) =>
      p === '/jobs' ||
      (p.startsWith('/jobs/') && !p.startsWith('/bulk-dispatch')),
  },
  {
    label: 'Technicians',
    href: '/technicians',
    icon: Users,
    matches: (p) => p.startsWith('/technicians'),
  },
  {
    label: 'Bulk Dispatch',
    href: '/bulk-dispatch',
    icon: Layers,
    matches: (p) => p.startsWith('/bulk-dispatch'),
  },
  {
    label: 'Alerts',
    href: '/alerts',
    icon: AlertTriangle,
    matches: (p) => p.startsWith('/alerts'),
    showAlertBadge: true,
  },
];

const TECHNICIAN_NAV: NavItem[] = [
  {
    label: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
    matches: (p) => p === '/dashboard',
  },
  {
    label: 'My Jobs',
    href: '/my-jobs',
    icon: ClipboardCheck,
    matches: (p) => p.startsWith('/my-jobs') || p.startsWith('/jobs/'),
  },
];

function pageSectionTitle(pathname: string, role: SafeUser['role']): string {
  if (pathname === '/dashboard') {
    return role === 'DISPATCHER' ? 'Operations Overview' : 'Field Workspace';
  }
  if (pathname === '/jobs/new') return 'Create Service Job';
  if (pathname.endsWith('/edit')) return 'Edit Service Job';
  if (pathname.startsWith('/jobs/')) return 'Service Job Dossier';
  if (pathname === '/jobs') return 'All Service Jobs';
  if (pathname.startsWith('/my-jobs')) return 'Assigned Schedule';
  if (pathname.startsWith('/technicians')) return 'Technician Roster';
  if (pathname.startsWith('/bulk-dispatch')) return 'Bulk Dispatch';
  if (pathname.startsWith('/alerts')) return 'Running-Late Alerts';
  return 'Operations Console';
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [activeAlertCount, setActiveAlertCount] = useState<number | null>(null);
  const badgeAbortRef = useRef<AbortController | null>(null);

  const navItems = user.role === 'DISPATCHER' ? DISPATCHER_NAV : TECHNICIAN_NAV;

  const refreshAlertBadge = useCallback(async () => {
    if (user.role !== 'DISPATCHER') return;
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
        setActiveAlertCount(body.meta.total);
      }
    } catch {
      // Badge updates silently on transient connectivity or abort
    }
  }, [user.role]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (user.role !== 'DISPATCHER') return;
    void refreshAlertBadge();

    const onAlertsChanged = () => void refreshAlertBadge();
    const onWindowFocus = () => void refreshAlertBadge();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshAlertBadge();
      }
    };

    window.addEventListener(LATE_ALERTS_CHANGED_EVENT, onAlertsChanged);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener(LATE_ALERTS_CHANGED_EVENT, onAlertsChanged);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      badgeAbortRef.current?.abort();
    };
  }, [refreshAlertBadge, user.role]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    toast.dismiss();
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setIsLoggingOut(false);
      router.push('/login');
      router.refresh();
    }
  };

  const sectionTitle = pageSectionTitle(pathname, user.role);
  const initials = useMemo(() => getUserInitials(user.name), [user.name]);
  const userVisual = useMemo(
    () => getTechnicianProfileVisual(user.name),
    [user.name],
  );

  const navigateFromCommand = (href: string) => {
    setCommandOpen(false);
    router.push(href);
  };

  const renderNavLinks = (isMobile = false) =>
    navItems.map((item) => {
      const active = item.matches(pathname);
      const Icon = item.icon;
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={() => {
            if (isMobile) setMobileOpen(false);
          }}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'group relative flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:outline-none',
            active
              ? 'bg-[#EFF6FF] text-[#1D4ED8] shadow-[inset_0_0_0_1px_#BFDBFE]'
              : 'text-[#475569] hover:bg-[#F5F8FD] hover:text-[#0B1D3A]',
          )}
        >
          {active ? (
            <span
              aria-hidden="true"
              className="absolute top-1.5 bottom-1.5 left-1 w-1 rounded-full bg-[#1D4ED8]"
            />
          ) : null}
          <span className="flex min-w-0 items-center gap-2.5 pl-1">
            <Icon
              className={cn(
                'h-4 w-4 shrink-0',
                active
                  ? 'text-[#1D4ED8]'
                  : 'text-[#64748B] group-hover:text-[#1D4ED8]',
              )}
              aria-hidden="true"
            />
            <span className="truncate">{item.label}</span>
          </span>

          {item.showAlertBadge && user.role === 'DISPATCHER' ? (
            <span
              data-testid="alerts-nav-badge"
              aria-label={
                activeAlertCount === null
                  ? 'Loading active running-late alerts'
                  : `${activeAlertCount} active running-late alerts`
              }
              className={cn(
                'tabular-nums inline-flex min-w-[1.35rem] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold leading-none',
                activeAlertCount !== null && activeAlertCount > 0
                  ? 'bg-[#DC2626] text-white'
                  : 'border border-[#DCE6F5] bg-[#F5F8FD] text-[#475569]',
              )}
            >
              {activeAlertCount === null ? '—' : activeAlertCount}
            </span>
          ) : null}
        </Link>
      );
    });

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#0B1D3A]">
      {/* Fixed Left Direction-1 Operations Rail (Desktop lg+) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-[#DCE6F5] bg-white text-[#0B1D3A] lg:flex">
        <div className="flex h-15 items-center gap-2.5 border-b border-[#DCE6F5] px-4">
          <Link
            href="/dashboard"
            className="flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <BrandMark size="sm" />
            <span className="font-display block truncate text-lg font-extrabold tracking-tight text-[#0B1D3A]">
              Field Dispatch
            </span>
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
        >
          {renderNavLinks(false)}
        </nav>

        <div className="border-t border-[#DCE6F5] p-3">
          <div className="rounded-xl border border-[#DCE6F5] bg-[#F5F8FD] px-3 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#0B1D3A]">
              {user.role === 'DISPATCHER' ? (
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]"
                  aria-hidden="true"
                />
              ) : (
                <Wrench
                  className="h-3.5 w-3.5 shrink-0 text-[#0369A1]"
                  aria-hidden="true"
                />
              )}
              <span>
                {user.role === 'DISPATCHER' ? 'Dispatch Console' : 'Field Workspace'}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[#475569]">
              {user.email}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-[#DCE6F5] bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Menu"
              aria-expanded={mobileOpen}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-[#DCE6F5] bg-white px-2.5 text-xs font-semibold text-[#0B1D3A] hover:bg-[#F5F8FD] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span>Menu</span>
            </button>

            <Badge variant={user.role === 'DISPATCHER' ? 'primary' : 'sky'}>
              {user.role === 'DISPATCHER' ? 'Dispatcher' : 'Technician'}
            </Badge>

            <span className="hidden truncate text-xs font-semibold text-[#475569] sm:inline">
              {sectionTitle}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden h-8.5 items-center gap-2 rounded-xl border border-[#DCE6F5] bg-[#F5F8FD] px-2.5 text-xs font-medium text-[#475569] transition-colors hover:border-[#93C5FD] hover:bg-white hover:text-[#0B1D3A] sm:inline-flex"
            >
              <CommandIcon className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              <span>Jump to…</span>
              <Kbd>⌘K</Kbd>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="fsd-interactive-btn inline-flex h-9 items-center gap-2 rounded-xl border border-[#DCE6F5] bg-white px-2 text-xs font-semibold text-[#0B1D3A] hover:border-[#93C5FD] hover:bg-[#F5F8FD]"
                >
                  <Avatar className="h-6 w-6">
                    {userVisual ? (
                      <AvatarImage src={userVisual.avatarUrl} alt={user.name} />
                    ) : null}
                    <AvatarFallback className="text-[11px]">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <span className="max-w-[130px] truncate sm:max-w-[190px]">
                    {user.name}
                  </span>
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 text-[#64748B]"
                    aria-hidden="true"
                  />
                </button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" className="w-60">
                <div className="px-2.5 py-2">
                  <p className="truncate text-xs font-bold text-[#0B1D3A]">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-[#64748B]" title={user.email}>
                    {user.email}
                  </p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => setCommandOpen(true)}
                  className="text-[#334155] data-[highlighted]:bg-[#F5F8FD] data-[highlighted]:text-[#0B1D3A]"
                >
                  <CommandIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Command palette</span>
                  <Kbd className="ml-auto">⌘K</Kbd>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={isLoggingOut}
                  onSelect={() => void handleLogout()}
                  className="text-[#B91C1C] data-[highlighted]:bg-[#FEF2F2] data-[highlighted]:text-[#991B1B]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isLoggingOut ? 'Signing out…' : 'Sign out'}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page Container */}
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      {/* Mobile Navigation Sheet */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          showCloseButton
          aria-label="Primary navigation drawer"
          className="text-[#0B1D3A]"
        >
          <SheetTitle className="sr-only">Primary navigation drawer</SheetTitle>
          <SheetDescription className="sr-only">
            Switch between operational queues and routes.
          </SheetDescription>

          <div className="flex h-15 items-center gap-2.5 border-b border-[#DCE6F5] px-4">
            <BrandMark size="sm" />
            <span className="font-display text-lg font-extrabold tracking-tight text-[#0B1D3A]">
              Field Dispatch
            </span>
          </div>

          <nav
            aria-label="Mobile navigation"
            className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
          >
            {renderNavLinks(true)}
          </nav>
        </SheetContent>
      </Sheet>

      {/* Instant Command Palette (⌘K / Ctrl+K) */}
      <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
        <CommandInput placeholder="Type a destination or action…" />
        <CommandList>
          <CommandEmpty>No matching workspace routes found.</CommandEmpty>
          <CommandGroup heading="Navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.href}
                  value={`${item.label} ${item.href}`}
                  onSelect={() => navigateFromCommand(item.href)}
                >
                  <Icon className="text-[#475569]" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.showAlertBadge &&
                  activeAlertCount !== null &&
                  activeAlertCount > 0 ? (
                    <CommandShortcut>{activeAlertCount} active</CommandShortcut>
                  ) : null}
                </CommandItem>
              );
            })}
          </CommandGroup>

          {user.role === 'DISPATCHER' ? (
            <>
              <CommandSeparator />
              <CommandGroup heading="Quick Actions">
                <CommandItem
                  value="Create new service job"
                  onSelect={() => navigateFromCommand('/jobs/new')}
                >
                  <Plus className="text-[#1D4ED8]" aria-hidden="true" />
                  <span>Create Service Job</span>
                </CommandItem>
              </CommandGroup>
            </>
          ) : null}

          <CommandSeparator />
          <CommandGroup heading="Account">
            <CommandItem
              value="Sign out"
              disabled={isLoggingOut}
              onSelect={() => {
                setCommandOpen(false);
                void handleLogout();
              }}
            >
              <LogOut className="text-[#B91C1C]" aria-hidden="true" />
              <span>Sign out ({user.name})</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}
