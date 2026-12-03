'use client';

import * as React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  MapPin,
  Search,
  Wrench,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { AnimatedBackground } from '@/components/motion/animated-background';
import { AnimatedBeam } from '@/components/motion/animated-beam';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
import { cn } from '@/lib/utils';

export type LandingServiceKey =
  | 'all'
  | 'cleaning'
  | 'electrical'
  | 'plumbing'
  | 'hvac'
  | 'inspection';

export interface LandingServiceItem {
  key: Exclude<LandingServiceKey, 'all'>;
  label: string;
  image: string;
  alt: string;
  summary: string;
}

export const LANDING_SERVICE_ITEMS: readonly LandingServiceItem[] = [
  {
    key: 'cleaning',
    label: 'Facility Cleaning',
    image: '/images/services/cleaning.webp',
    alt: 'Facility technician sanitizing commercial stainless-steel work surfaces',
    summary: 'Sanitization, filter upkeep, and preventative site handoffs.',
  },
  {
    key: 'electrical',
    label: 'Electrical Panels',
    image: '/images/services/electrical.webp',
    alt: 'Licensed electrical technician inspecting an industrial distribution panel',
    summary: 'Breaker diagnostics, circuit load tests, and panel lockouts.',
  },
  {
    key: 'plumbing',
    label: 'Plumbing Systems',
    image: '/images/services/plumbing.webp',
    alt: 'Plumbing specialist tightening brass manifold valves in a commercial plant room',
    summary: 'Pressurized pipe repairs, manifold checks, and emergency shutoffs.',
  },
  {
    key: 'hvac',
    label: 'HVAC & Climate',
    image: '/images/services/hvac.webp',
    alt: 'HVAC engineer testing rooftop chiller gauges outdoors in clear daylight',
    summary: 'Chiller commissioning, refrigerant diagnostics, and seasonal tune-ups.',
  },
  {
    key: 'inspection',
    label: 'Safety Audits',
    image: '/images/services/inspection.webp',
    alt: 'Field safety inspector reviewing site checklist on a rugged tablet',
    summary: 'Routine compliance sign-offs with structured completion notes.',
  },
];

const WORKFLOW_DESTINATIONS = [
  {
    id: 'dispatcher',
    label: 'Dispatcher · Live Queue',
    targetHref: '/dashboard',
    sectionId: 'how-it-works',
    hint: 'KPI overview, unassigned backlog, and daily technician timeline',
  },
  {
    id: 'schedule',
    label: 'Jobs · Filter & Assign',
    targetHref: '/jobs',
    sectionId: 'services',
    hint: 'Search across work orders, filter statuses, and resolve overlaps',
  },
  {
    id: 'technician',
    label: 'Field · My Jobs',
    targetHref: '/my-jobs',
    sectionId: 'capabilities',
    hint: 'Focused active visits, lifecycle actions, parts, and notes',
  },
  {
    id: 'alerts',
    label: 'Alerts · Late Monitor',
    targetHref: '/alerts',
    sectionId: 'capabilities',
    hint: 'Real-time overdue checks keyed cleanly to schedule versions',
  },
] as const;

interface LandingFilterContextValue {
  selectedService: LandingServiceKey;
  setSelectedService: React.Dispatch<React.SetStateAction<LandingServiceKey>>;
}

const LandingFilterContext = React.createContext<LandingFilterContextValue>({
  selectedService: 'all',
  setSelectedService: () => {},
});

/**
 * Shared client filter state binding hero discovery bar, Section 2 showcase,
 * and Section 5 category strip without forcing full-page wrappers into client JS.
 */
export function LandingFilterProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [selectedService, setSelectedService] =
    React.useState<LandingServiceKey>('all');

  const value = React.useMemo(
    () => ({ selectedService, setSelectedService }),
    [selectedService],
  );

  return (
    <LandingFilterContext.Provider value={value}>
      {children}
    </LandingFilterContext.Provider>
  );
}

interface LandingDiscoveryBarProps {
  selectedService: LandingServiceKey;
  onSelectService: (key: LandingServiceKey) => void;
  isSignedIn: boolean;
}

/**
 * Hero discovery interaction bar inspired by the visual reference, mapped
 * strictly to real supported Field Dispatch Service workflows and categories.
 */
export function LandingDiscoveryBar({
  selectedService,
  onSelectService,
  isSignedIn,
}: LandingDiscoveryBarProps) {
  const [workflowId, setWorkflowId] =
    React.useState<(typeof WORKFLOW_DESTINATIONS)[number]['id']>('dispatcher');
  const shouldReduceMotion = useReducedMotion();
  const hintId = React.useId();

  const activeWorkflow =
    WORKFLOW_DESTINATIONS.find((item) => item.id === workflowId) ??
    WORKFLOW_DESTINATIONS[0];

  const handleGuestExplore = () => {
    const targetId =
      selectedService !== 'all' ? 'services' : activeWorkflow.sectionId;
    document.getElementById(targetId)?.scrollIntoView({
      behavior: shouldReduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <div data-hero-search className="mx-auto w-full max-w-[700px] lg:max-w-[740px]">
      <div className="flex flex-col gap-1.5 rounded-[16px] border border-white/90 bg-white p-1.5 shadow-[0_22px_50px_-12px_rgba(11,29,58,0.28)] sm:flex-row sm:items-stretch sm:gap-1.5">
        <label className="group relative flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[11px] border border-[#E2E8F0] bg-white px-3.5 transition-[border-color,box-shadow] duration-150 hover:border-[#B6C8E2] focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/20 sm:h-12">
          <Search
            className="h-4 w-4 shrink-0 text-[#475569] transition-colors group-focus-within:text-[#1D4ED8]"
            aria-hidden="true"
          />
          <span className="sr-only">Filter service discipline</span>
          <select
            aria-label="Filter service discipline"
            value={selectedService}
            onChange={(event) => {
              const next = event.target.value as LandingServiceKey;
              onSelectService(next);
              const target = document.getElementById('services');
              if (target && next !== 'all') {
                target.scrollIntoView({
                  behavior: shouldReduceMotion ? 'auto' : 'smooth',
                  block: 'start',
                });
              }
            }}
            className="w-full min-w-0 cursor-pointer appearance-none bg-transparent pr-5 text-[13.5px] font-medium text-[#0B1D3A] focus:outline-none sm:text-sm"
          >
            <option value="all">All field disciplines (5)</option>
            {LANDING_SERVICE_ITEMS.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-[#64748B]"
            aria-hidden="true"
          />
        </label>

        <label className="group relative flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[11px] border border-[#E2E8F0] bg-white px-3.5 transition-[border-color,box-shadow] duration-150 hover:border-[#B6C8E2] focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/20 sm:h-12">
          <MapPin
            className="h-4 w-4 shrink-0 text-[#475569] transition-colors group-focus-within:text-[#1D4ED8]"
            aria-hidden="true"
          />
          <span className="sr-only">Choose operational workspace</span>
          <select
            aria-label="Choose operational workspace"
            aria-describedby={hintId}
            value={workflowId}
            onChange={(event) =>
              setWorkflowId(
                event.target.value as (typeof WORKFLOW_DESTINATIONS)[number]['id'],
              )
            }
            className="w-full min-w-0 cursor-pointer appearance-none bg-transparent pr-5 text-[13.5px] font-medium text-[#0B1D3A] focus:outline-none sm:text-sm"
          >
            {WORKFLOW_DESTINATIONS.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-[#64748B]"
            aria-hidden="true"
          />
        </label>

        <motion.div
          whileHover={shouldReduceMotion ? undefined : { y: -0.5 }}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 460, damping: 30 }}
          className="shrink-0"
        >
          {isSignedIn ? (
            <Button
              asChild
              variant="primary"
              size="lg"
              className="h-11 w-full rounded-[11px] bg-[#145AE6] px-6 text-sm font-semibold text-white shadow-none hover:bg-[#1049BF] sm:h-12 sm:w-auto"
            >
              <Link href={activeWorkflow.targetHref}>Open Workspace</Link>
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={handleGuestExplore}
              className="h-11 w-full rounded-[11px] bg-[#145AE6] px-6 text-sm font-semibold text-white shadow-none hover:bg-[#1049BF] sm:h-12 sm:w-auto"
            >
              Inspect Workflow
            </Button>
          )}
        </motion.div>
      </div>
      <span id={hintId} className="sr-only">
        {activeWorkflow.hint}
      </span>
    </div>
  );
}

/**
 * Compact interactive Step 02 widget showing overlap conflict detection (409)
 * versus clean technician reassignment inside a frame matching Steps 01 & 03.
 */
export function LandingInteractiveStage() {
  const [candidate, setCandidate] = React.useState<'arjun' | 'priya'>('arjun');
  const stageRef = React.useRef<HTMLDivElement>(null);
  const jobRef = React.useRef<HTMLDivElement>(null);
  const techRef = React.useRef<HTMLDivElement>(null);

  const isConflict = candidate === 'arjun';
  const activeName = candidate === 'arjun' ? 'Arjun Nair' : 'Priya Sharma';
  const activeVisual = getTechnicianProfileVisual(activeName);

  return (
    <div
      ref={stageRef}
      className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#DCE6F5] bg-[#F5F8FD] p-3.5 sm:h-60"
    >
      <span className="absolute left-3 top-3 z-20 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white font-mono text-xs font-bold text-[#0B1D3A] shadow-sm">
        02
      </span>

      <AnimatedBeam
        containerRef={stageRef}
        fromRef={jobRef}
        toRef={techRef}
        pathColor={isConflict ? '#FECDD3' : '#BFDBFE'}
        gradientStartColor={isConflict ? '#E11D48' : '#1D4ED8'}
        gradientStopColor={isConflict ? '#BE123C' : '#0284C7'}
      />

      <div className="relative z-10 flex items-center justify-end gap-2 pb-2 pl-9">
        <div
          role="group"
          aria-label="Preview overlap resolution"
          className="inline-flex rounded-lg border border-[#DCE6F5] bg-white p-0.5 shadow-xs"
        >
          <AnimatedBackground
            activeId={candidate}
            className={isConflict ? 'bg-rose-600' : 'bg-[#1D4ED8]'}
          >
            <button
              type="button"
              data-id="arjun"
              onClick={() => setCandidate('arjun')}
              className={cn(
                'cursor-pointer whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
                candidate === 'arjun'
                  ? 'text-white'
                  : 'text-[#475569] hover:text-[#0B1D3A]',
              )}
            >
              Arjun (Busy)
            </button>
            <button
              type="button"
              data-id="priya"
              onClick={() => setCandidate('priya')}
              className={cn(
                'cursor-pointer whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
                candidate === 'priya'
                  ? 'text-white'
                  : 'text-[#475569] hover:text-[#0B1D3A]',
              )}
            >
              Priya (Open)
            </button>
          </AnimatedBackground>
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-2 gap-2.5">
        <div
          ref={jobRef}
          className="rounded-xl border border-[#DCE6F5] bg-white p-2.5"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-[#1D4ED8]">
              JOB-408
            </span>
            <CalendarClock className="h-3.5 w-3.5 text-[#1D4ED8]" />
          </div>
          <p className="mt-1 truncate text-xs font-semibold text-[#0B1D3A]">
            AHU Panel Check
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
            10:00 · v3
          </p>
        </div>

        <div
          ref={techRef}
          className={cn(
            'rounded-xl border bg-white p-2.5 transition-colors',
            isConflict ? 'border-rose-300' : 'border-emerald-300',
          )}
        >
          <div className="flex items-center gap-2">
            <Avatar className="h-7 w-7 border border-[#DCE6F5]">
              {activeVisual ? (
                <AvatarImage src={activeVisual.avatarUrl} alt={activeName} />
              ) : null}
              <AvatarFallback className="text-[11px]">
                {candidate === 'arjun' ? 'AN' : 'PS'}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#0B1D3A]">
                {activeName}
              </p>
              <p className="truncate text-[11px] text-[#64748B]">
                {isConflict ? '10:30 overlap' : 'Window free'}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div
        role="status"
        className={cn(
          'relative z-10 mt-2.5 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium',
          isConflict
            ? 'border-rose-200 bg-rose-50 text-rose-800'
            : 'border-emerald-200 bg-emerald-50 text-emerald-800',
        )}
      >
        {isConflict ? (
          <>
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>409 Conflict blocked before double-booking.</span>
          </>
        ) : (
          <>
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>Assigned cleanly · Schedule v4 synced.</span>
          </>
        )}
      </div>
    </div>
  );
}

interface LandingInteractiveSectionsProps {
  isSignedIn: boolean;
}

const SERVICE_CATEGORY_CHIPS = [
  { label: 'HVAC Repair', key: 'hvac' as const, accent: 'bg-sky-100 text-[#1D4ED8]' },
  { label: 'Electrical Panels', key: 'electrical' as const, accent: 'bg-amber-100 text-amber-800' },
  { label: 'Plumbing Systems', key: 'plumbing' as const, accent: 'bg-emerald-100 text-emerald-800' },
  { label: 'Facility Cleaning', key: 'cleaning' as const, accent: 'bg-blue-100 text-[#1D4ED8]' },
  { label: 'Safety Audits', key: 'inspection' as const, accent: 'bg-rose-100 text-rose-700' },
  { label: 'Conflict Guard', key: 'all' as const, accent: 'bg-sky-100 text-[#1D4ED8]' },
  { label: 'Bulk Dispatch', key: 'all' as const, accent: 'bg-amber-100 text-amber-800' },
  { label: 'Late Alerts', key: 'all' as const, accent: 'bg-rose-100 text-rose-700' },
  { label: 'Parts Ledger', key: 'all' as const, accent: 'bg-emerald-100 text-emerald-800' },
];

/**
 * Interactive discovery bar + asymmetrical Services bento showcase matching
 * the visual reference's sunlit card crop rhythm and warm bottom-left glow.
 */
export function LandingHeroDiscoveryControl({
  isSignedIn,
}: LandingInteractiveSectionsProps) {
  const { selectedService, setSelectedService } =
    React.useContext(LandingFilterContext);

  return (
    <LandingDiscoveryBar
      selectedService={selectedService}
      onSelectService={setSelectedService}
      isSignedIn={isSignedIn}
    />
  );
}

export function LandingServicesInteractiveShell({
  isSignedIn,
}: LandingInteractiveSectionsProps) {
  const { selectedService, setSelectedService } =
    React.useContext(LandingFilterContext);

  const isHighlighted = (key: Exclude<LandingServiceKey, 'all'>) =>
    selectedService === 'all' || selectedService === key;

  return (
    <section
      id="services"
      className="fsd-services-warm relative z-20 scroll-mt-20 px-4 pb-16 pt-12 sm:px-8 sm:pt-14"
    >
      <div className="mx-auto max-w-6xl">
        <div className="text-center">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#FEF08A] text-[#0B1D3A]">
            <Wrench className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2
            data-reveal-heading
            className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#0B1D3A] sm:text-5xl"
          >
            Services dispatched daily
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-[#475569] sm:text-base">
            Five field disciplines managed from one overlap-checked board.
          </p>
          {selectedService !== 'all' ? (
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#DCE6F5] bg-[#F5F8FD] px-3 py-1 text-xs font-semibold text-[#1D4ED8]">
              <span>
                Highlighting:{' '}
                {
                  LANDING_SERVICE_ITEMS.find((s) => s.key === selectedService)
                    ?.label
                }
              </span>
              <button
                type="button"
                onClick={() => setSelectedService('all')}
                className="underline hover:text-[#0B1D3A]"
              >
                Show all
              </button>
            </div>
          ) : null}
        </div>

        {/* Asymmetric Bento Grid matching the visual reference */}
        <div
          data-reveal-group
          className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-12"
        >
          {LANDING_SERVICE_ITEMS.slice(0, 2).map((service) => (
            <button
              key={service.key}
              type="button"
              data-reveal-item
              onClick={() =>
                setSelectedService((prev) =>
                  prev === service.key ? 'all' : service.key,
                )
              }
              className={cn(
                'fsd-photo-frame group relative overflow-hidden rounded-3xl bg-[#F5F8FD] text-left shadow-sm transition-[transform,opacity,box-shadow] duration-200 md:col-span-3',
                selectedService === service.key
                  ? 'ring-2 ring-[#1D4ED8] ring-offset-2 ring-offset-white'
                  : '',
                !isHighlighted(service.key) && 'opacity-50',
              )}
            >
              <div className="aspect-[4/3] w-full overflow-hidden">
                <Image
                  src={service.image}
                  alt={service.alt}
                  width={880}
                  height={656}
                  className="h-full w-full object-cover"
                />
              </div>
              <span className="absolute bottom-3.5 left-3.5 rounded-full bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-[#0B1D3A] shadow-sm">
                {service.label}
              </span>
            </button>
          ))}

          {/* Editorial workflow proof + View all control matching reference Row 1 right */}
          <div
            data-reveal-item
            className="flex flex-col justify-between px-1 py-2 md:col-span-6 md:px-4"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="max-w-sm">
                <p className="text-base font-medium leading-relaxed text-[#0B1D3A]">
                  “Every assignment checks technician overlap, bumps schedule
                  versions atomically, and logs parts and closing notes on the
                  visit timeline.”
                </p>
                <p className="mt-2.5 text-xs font-semibold text-[#64748B]">
                  — NestJS + Prisma Dispatch Guard
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedService('all')}
                className="shrink-0 self-start rounded-xl border-[#DCE6F5] bg-white"
              >
                View all disciplines
              </Button>
            </div>
            <p className="mt-4 hidden text-xs text-[#64748B] md:block">
              Click any card below or use the hero selector above to focus on a
              single trade crew.
            </p>
          </div>

          {/* Bottom Row: Offset 3 Cards on right (cols 4-12) with quiet cobalt CTA anchored left */}
          <div
            data-reveal-item
            className="hidden flex-col justify-end pb-1 md:col-span-3 md:flex"
          >
            <Button asChild variant="primary" size="md" className="self-start rounded-xl">
              <Link href={isSignedIn ? '/jobs' : '#how-it-works'}>
                {isSignedIn ? 'Open All Jobs' : 'See 3-step dispatch'}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>

          {LANDING_SERVICE_ITEMS.slice(2).map((service) => (
            <button
              key={service.key}
              type="button"
              data-reveal-item
              onClick={() =>
                setSelectedService((prev) =>
                  prev === service.key ? 'all' : service.key,
                )
              }
              className={cn(
                'fsd-photo-frame group relative overflow-hidden rounded-3xl bg-[#F5F8FD] text-left shadow-sm transition-[transform,opacity,box-shadow] duration-200 md:col-span-3',
                selectedService === service.key
                  ? 'ring-2 ring-[#1D4ED8] ring-offset-2 ring-offset-white'
                  : '',
                !isHighlighted(service.key) && 'opacity-50',
              )}
            >
              <div className="aspect-[4/3] w-full overflow-hidden">
                <Image
                  src={service.image}
                  alt={service.alt}
                  width={880}
                  height={656}
                  className="h-full w-full object-cover"
                />
              </div>
              <span className="absolute bottom-3.5 left-3.5 rounded-full bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-[#0B1D3A] shadow-sm">
                {service.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function LandingCategoryStrip({ isSignedIn }: { isSignedIn: boolean }) {
  const { setSelectedService } = React.useContext(LandingFilterContext);

  const handleChipClick = (key: LandingServiceKey) => {
    setSelectedService(key);
    const targetId = key === 'all' ? 'capabilities' : 'services';
    document
      .getElementById(targetId)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      aria-label="Dispatch disciplines and operational tools"
      className="relative bg-[#FDE047]"
    >
      {/* Top scalloped wave transitioning from warm cream */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 24"
        preserveAspectRatio="none"
        className="block h-5 w-full bg-[#FFFBEB] text-[#FDE047] sm:h-6"
      >
        <path
          fill="currentColor"
          d="M0,24 Q20,0 40,24 Q60,0 80,24 Q100,0 120,24 Q140,0 160,24 Q180,0 200,24 Q220,0 240,24 Q260,0 280,24 Q300,0 320,24 Q340,0 360,24 Q380,0 400,24 Q420,0 440,24 Q460,0 480,24 Q500,0 520,24 Q540,0 560,24 Q580,0 600,24 Q620,0 640,24 Q660,0 680,24 Q700,0 720,24 Q740,0 760,24 Q780,0 800,24 Q820,0 840,24 Q860,0 880,24 Q900,0 920,24 Q940,0 960,24 Q980,0 1000,24 Q1020,0 1040,24 Q1060,0 1080,24 Q1100,0 1120,24 Q1140,0 1160,24 Q1180,0 1200,24 Q1220,0 1240,24 Q1260,0 1280,24 Q1300,0 1320,24 Q1340,0 1360,24 Q1380,0 1400,24 Q1420,0 1440,24 L1440,24 L0,24 Z"
        />
      </svg>

      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-center justify-center gap-3">
          {SERVICE_CATEGORY_CHIPS.map((chip) =>
            isSignedIn ? (
              <Link
                key={chip.label}
                href="/jobs"
                className="inline-flex items-center gap-2.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#0B1D3A] shadow-sm transition-transform duration-150 hover:-translate-y-0.5 sm:text-sm"
              >
                <span
                  className={cn(
                    'inline-flex h-6 w-6 items-center justify-center rounded-full',
                    chip.accent,
                  )}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {chip.label}
              </Link>
            ) : (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleChipClick(chip.key)}
                className="inline-flex items-center gap-2.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#0B1D3A] shadow-sm transition-transform duration-150 hover:-translate-y-0.5 sm:text-sm"
              >
                <span
                  className={cn(
                    'inline-flex h-6 w-6 items-center justify-center rounded-full',
                    chip.accent,
                  )}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {chip.label}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Bottom scalloped wave transitioning into crisp white */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 24"
        preserveAspectRatio="none"
        className="block h-5 w-full bg-white text-[#FDE047] sm:h-6"
      >
        <path
          fill="currentColor"
          d="M0,0 Q20,24 40,0 Q60,24 80,0 Q100,24 120,0 Q140,24 160,0 Q180,24 200,0 Q220,24 240,0 Q260,24 280,0 Q300,24 320,0 Q340,24 360,0 Q380,24 400,0 Q420,24 440,0 Q460,24 480,0 Q500,24 520,0 Q540,24 560,0 Q580,24 600,0 Q620,24 640,0 Q660,24 680,0 Q700,24 720,0 Q740,24 760,0 Q780,24 800,0 Q820,24 840,0 Q860,24 880,0 Q900,24 920,0 Q940,24 960,0 Q980,24 1000,0 Q1020,24 1040,0 Q1060,24 1080,0 Q1100,24 1120,0 Q1140,24 1160,0 Q1180,24 1200,0 Q1220,24 1240,0 Q1260,24 1280,0 Q1300,24 1320,0 Q1340,24 1360,0 Q1380,24 1400,0 Q1420,24 1440,0 L1440,0 L0,0 Z"
        />
      </svg>
    </section>
  );
}

export function LandingSecurityBadge() {
  return (
    <div
      data-hero-trust
      className="inline-flex items-center justify-center gap-2.5 text-white/95 select-none"
    >
      {/* Left Decorative Laurel Wreath */}
      <svg
        viewBox="0 0 28 40"
        fill="none"
        aria-hidden="true"
        className="h-8 w-5 shrink-0 text-white/95 sm:h-9 sm:w-6"
      >
        <path
          d="M21 37C12 31 8 21 12 7"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M11 8C7.5 8 5.5 5.5 7 3.5C9.5 4 11.5 6 11 8Z"
          fill="currentColor"
        />
        <path
          d="M9.5 14C6 13.5 4.2 10.8 6 9C8.6 9.8 10.2 11.8 9.5 14Z"
          fill="currentColor"
        />
        <path
          d="M9.2 20.5C5.6 20 3.8 17.4 5.8 15.5C8.4 16.3 10 18.4 9.2 20.5Z"
          fill="currentColor"
        />
        <path
          d="M10.8 27C7.2 27 5.2 24.6 7 22.4C9.5 23 11.2 25 10.8 27Z"
          fill="currentColor"
        />
        <path
          d="M14.5 32.8C11.2 33.4 9 31.4 10.2 29C12.7 29.2 14.5 30.8 14.5 32.8Z"
          fill="currentColor"
        />
        <path
          d="M13 13C15.8 11.5 17 9 15 7.5C13 8.5 12.2 10.8 13 13Z"
          fill="currentColor"
        />
        <path
          d="M12.5 19.5C15.5 18.2 16.8 15.8 15 14.2C12.8 15.2 11.8 17.4 12.5 19.5Z"
          fill="currentColor"
        />
        <path
          d="M13.8 25.8C16.8 24.8 18.2 22.5 16.6 20.8C14.3 21.6 13.2 23.6 13.8 25.8Z"
          fill="currentColor"
        />
      </svg>

      <div className="text-center text-[11px] font-semibold leading-[1.2] tracking-tight text-white/95 sm:text-xs">
        <span className="block">Server-enforced RBAC</span>
        <span className="block text-white/90">Dispatcher &amp; Technician</span>
      </div>

      {/* Right Mirrored Decorative Laurel Wreath */}
      <svg
        viewBox="0 0 28 40"
        fill="none"
        aria-hidden="true"
        className="h-8 w-5 shrink-0 -scale-x-100 text-white/95 sm:h-9 sm:w-6"
      >
        <path
          d="M21 37C12 31 8 21 12 7"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M11 8C7.5 8 5.5 5.5 7 3.5C9.5 4 11.5 6 11 8Z"
          fill="currentColor"
        />
        <path
          d="M9.5 14C6 13.5 4.2 10.8 6 9C8.6 9.8 10.2 11.8 9.5 14Z"
          fill="currentColor"
        />
        <path
          d="M9.2 20.5C5.6 20 3.8 17.4 5.8 15.5C8.4 16.3 10 18.4 9.2 20.5Z"
          fill="currentColor"
        />
        <path
          d="M10.8 27C7.2 27 5.2 24.6 7 22.4C9.5 23 11.2 25 10.8 27Z"
          fill="currentColor"
        />
        <path
          d="M14.5 32.8C11.2 33.4 9 31.4 10.2 29C12.7 29.2 14.5 30.8 14.5 32.8Z"
          fill="currentColor"
        />
        <path
          d="M13 13C15.8 11.5 17 9 15 7.5C13 8.5 12.2 10.8 13 13Z"
          fill="currentColor"
        />
        <path
          d="M12.5 19.5C15.5 18.2 16.8 15.8 15 14.2C12.8 15.2 11.8 17.4 12.5 19.5Z"
          fill="currentColor"
        />
        <path
          d="M13.8 25.8C16.8 24.8 18.2 22.5 16.6 20.8C14.3 21.6 13.2 23.6 13.8 25.8Z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}
