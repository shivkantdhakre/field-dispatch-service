'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LATE_ALERTS_CHANGED_EVENT } from '@/lib/alerts-events';
import type { PaginatedLateAlertsResponse, SafeUser } from '@/lib/types';

interface NavItem {
  label: string;
  href: string;
  badge?: string;
  isAlertBadge?: boolean;
  alertCount?: number | null;
}

export function AppShell({
  user,
  children,
}: {
  user: SafeUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [lateAlertCount, setLateAlertCount] = useState<number | null>(null);

  const isDispatcher = user.role === 'DISPATCHER';
  const lastBadgeFetchAtRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  const refreshLateAlertBadge = useCallback(
    async (force = false) => {
      if (!isDispatcher) {
        return;
      }

      const now = Date.now();
      if (!force && now - lastBadgeFetchAtRef.current < 400) {
        return;
      }
      lastBadgeFetchAtRef.current = now;

      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;

      try {
        const response = await fetch('/api/late-alerts?page=1&pageSize=1', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) {
          return;
        }
        const payload = (await response.json()) as PaginatedLateAlertsResponse;
        if (typeof payload?.meta?.total === 'number') {
          setLateAlertCount(payload.meta.total);
        }
      } catch {
        // Ignore aborted or transient background badge refresh errors
      }
    },
    [isDispatcher],
  );

  // Refresh on mount and whenever navigating between app routes
  useEffect(() => {
    if (!isDispatcher) {
      return;
    }
    void refreshLateAlertBadge(true);
  }, [isDispatcher, pathname, refreshLateAlertBadge]);

  // Refresh when tab becomes visible, regains focus, or after dismissals
  useEffect(() => {
    if (!isDispatcher) {
      return;
    }

    const handleFocus = () => {
      void refreshLateAlertBadge(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshLateAlertBadge(false);
      }
    };

    const handleAlertsChanged = () => {
      void refreshLateAlertBadge(true);
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener(LATE_ALERTS_CHANGED_EVENT, handleAlertsChanged);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener(LATE_ALERTS_CHANGED_EVENT, handleAlertsChanged);
      activeAbortRef.current?.abort();
    };
  }, [isDispatcher, refreshLateAlertBadge]);

  const navItems: NavItem[] = isDispatcher
    ? [
        { label: 'Dashboard', href: '/dashboard', badge: 'Overview' },
        { label: 'All Jobs', href: '/jobs' },
        { label: 'Technicians', href: '/technicians' },
        { label: 'Bulk Dispatch', href: '/bulk-dispatch' },
        {
          label: 'Alerts',
          href: '/alerts',
          isAlertBadge: true,
          alertCount: lateAlertCount,
        },
      ]
    : [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'My Jobs', href: '/my-jobs' },
      ];

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setMenuOpen(false);
      router.push('/login');
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Sidebar */}
      <aside
        className={`${
          mobileNavOpen ? 'block' : 'hidden'
        } w-full border-b border-slate-200 bg-slate-900 text-slate-100 lg:block lg:min-h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <Link
            href="/dashboard"
            className="text-sm font-bold tracking-wide text-white"
          >
            Field Service Dispatch
          </Link>
        </div>

        <nav className="space-y-1 p-3" aria-label="Primary navigation">
          {navItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));

            const alertCount = item.alertCount ?? null;
            const hasAlerts = alertCount !== null && alertCount > 0;

            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {item.isAlertBadge ? (
                  <span
                    data-testid="alerts-nav-badge"
                    aria-label={
                      alertCount === null
                        ? 'Loading active late alerts count'
                        : `${alertCount} active late alerts`
                    }
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      hasAlerts
                        ? isActive
                          ? 'bg-white text-rose-700'
                          : 'bg-rose-500 text-white'
                        : isActive
                          ? 'bg-sky-500 text-white'
                          : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {alertCount === null ? '—' : alertCount}
                  </span>
                ) : item.badge ? (
                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              Menu
            </button>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isDispatcher
                  ? 'bg-sky-50 text-sky-800 ring-1 ring-sky-200'
                  : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
              }`}
            >
              {isDispatcher ? 'Dispatcher' : 'Technician'}
            </span>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-sm hover:bg-slate-50"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
            >
              <span className="font-medium text-slate-800">{user.name}</span>
              <span className="text-xs text-slate-500">▾</span>
            </button>

            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 z-20 mt-2 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
              >
                <div className="border-b border-slate-100 px-3 py-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {user.email}
                  </p>
                  <p className="mt-1 text-[11px] font-medium uppercase tracking-wider text-sky-700">
                    Role: {user.role}
                  </p>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="mt-1 flex w-full items-center rounded-md px-3 py-2 text-left text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  {isLoggingOut ? 'Signing out...' : 'Sign out'}
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
