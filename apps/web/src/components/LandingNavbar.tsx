'use client';

import * as React from 'react';
import Link from 'next/link';
import { Menu } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { BrandMark } from '@/components/BrandMark';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

interface LandingNavbarProps {
  user: {
    name: string;
    role: 'DISPATCHER' | 'TECHNICIAN';
  } | null;
}

const NAV_LINKS = [
  { href: '#services', label: 'Services' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#capabilities', label: 'Capabilities' },
  { href: '#technicians', label: 'Technicians' },
] as const;

export function LandingNavbar({ user }: LandingNavbarProps) {
  const [scrolled, setScrolled] = React.useState(false);
  const shouldReduceMotion = useReducedMotion();

  React.useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleAnchorSelect = (href: string) => {
    const id = href.replace('#', '');
    document.getElementById(id)?.scrollIntoView({
      behavior: shouldReduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <header
      data-hero-nav
      data-scrolled={scrolled ? 'true' : 'false'}
      className={cn(
        'fixed inset-x-0 top-0 z-40 h-[var(--navbar-height,64px)] transition-[background-color,box-shadow,border-color,backdrop-filter] duration-200 ease-[var(--ease-out)]',
        scrolled
          ? 'border-b border-white/15 bg-[#0F52DC]/92 shadow-[0_8px_24px_-8px_rgba(11,29,58,0.28)] backdrop-blur-md'
          : 'border-b border-transparent bg-transparent',
      )}
    >
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:outline-none"
        >
          <BrandMark tone="hero" size="md" />
          <span className="font-display text-lg font-extrabold tracking-tight whitespace-nowrap text-white sm:text-xl">
            Field Dispatch
          </span>
        </Link>

        <nav
          aria-label="Landing navigation"
          className="hidden items-center gap-7 text-sm font-medium whitespace-nowrap text-white/95 lg:flex xl:gap-8"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="fsd-nav-link whitespace-nowrap text-white/90 transition-colors duration-150 hover:text-white focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:outline-none"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {user ? (
            <>
              <span className="hidden text-xs font-medium whitespace-nowrap text-white/90 xl:inline">
                {user.name} · {user.role}
              </span>
              <motion.div
                whileHover={shouldReduceMotion ? undefined : { y: -1 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 440, damping: 28 }}
              >
                <Button
                  asChild
                  variant="hero"
                  size="md"
                  className="h-9 rounded-xl px-4 font-semibold whitespace-nowrap shadow-sm sm:h-10 sm:px-5"
                >
                  <Link href="/dashboard">Open Dashboard</Link>
                </Button>
              </motion.div>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-xl px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white/95 transition-colors duration-150 hover:bg-white/12 hover:text-white focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:outline-none sm:px-3.5 sm:py-2 sm:text-sm"
              >
                Sign in
              </Link>
              <motion.div
                whileHover={shouldReduceMotion ? undefined : { y: -1 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 440, damping: 28 }}
                className="hidden sm:block"
              >
                <Button
                  asChild
                  variant="hero"
                  size="md"
                  className="h-9 rounded-xl bg-white px-4 font-semibold whitespace-nowrap text-[#1251DA] shadow-sm hover:bg-[#EFF6FF] sm:h-10 sm:px-5"
                >
                  <a href="#services">Explore Dispatch</a>
                </Button>
              </motion.div>
            </>
          )}

          <div className="lg:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  className="fsd-interactive-btn inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/12 text-white backdrop-blur-xs hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:outline-none"
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {NAV_LINKS.map((item) => (
                  <DropdownMenuItem
                    key={item.href}
                    onSelect={() => handleAnchorSelect(item.href)}
                    className="text-[#0B1D3A] data-[highlighted]:bg-[#EFF6FF] data-[highlighted]:text-[#1D4ED8]"
                  >
                    {item.label}
                  </DropdownMenuItem>
                ))}
                {!user ? (
                  <DropdownMenuItem
                    onSelect={() => handleAnchorSelect('#services')}
                    className="font-semibold text-[#1D4ED8] data-[highlighted]:bg-[#EFF6FF] sm:hidden"
                  >
                    Explore Dispatch
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </header>
  );
}
