import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  History,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import {
  LandingCategoryStrip,
  LandingFilterProvider,
  LandingHeroDiscoveryControl,
  LandingInteractiveStage,
  LandingSecurityBadge,
  LandingServicesInteractiveShell,
} from '@/components/LandingInteractiveStage';
import { LandingMotionOrchestrator } from '@/components/LandingMotionOrchestrator';
import { LandingNavbar } from '@/components/LandingNavbar';
import { Button } from '@/components/ui/button';
import { getCurrentUser } from '@/lib/auth-server';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';

const HERO_FAN_CARDS = [
  {
    src: '/images/hero/tech-hvac.webp',
    alt: 'HVAC specialist carrying diagnostic gauges outdoors under a clear blue sky',
    outerClass:
      'z-[1] -mr-6 translate-y-[18%] -rotate-[7deg] w-[var(--hero-card-edge-w)] sm:-mr-8 lg:-mr-10',
    surfaceClass:
      'rounded-[18px] border-[2.5px] border-white/95 shadow-[0_18px_36px_-12px_rgba(11,29,58,0.28)] sm:rounded-[22px]',
  },
  {
    src: '/images/hero/tech-electrical.webp',
    alt: 'Electrical technician holding a digital multimeter outdoors in bright daylight',
    outerClass:
      'z-[2] -mr-5 translate-y-[8%] -rotate-[3.5deg] w-[var(--hero-card-mid-w)] sm:-mr-7 lg:-mr-9',
    surfaceClass:
      'rounded-[20px] border-[2.5px] border-white/95 shadow-[0_20px_40px_-12px_rgba(11,29,58,0.3)] sm:rounded-[24px]',
  },
  {
    src: '/images/hero/tech-lead.webp',
    alt: 'Lead field engineer smiling with diagnostic inspection kit under clear sky',
    outerClass: 'z-[3] translate-y-0 w-[var(--hero-card-center-w)]',
    surfaceClass:
      'rounded-[22px] border-[3px] border-white shadow-[0_26px_52px_-12px_rgba(11,29,58,0.36)] sm:rounded-[28px]',
  },
  {
    src: '/images/hero/tech-plumbing.webp',
    alt: 'Plumbing technician holding a brass pressure wrench in natural morning light',
    outerClass:
      'z-[2] -ml-5 translate-y-[8%] rotate-[3.5deg] w-[var(--hero-card-mid-w)] sm:-ml-7 lg:-ml-9',
    surfaceClass:
      'rounded-[20px] border-[2.5px] border-white/95 shadow-[0_20px_40px_-12px_rgba(11,29,58,0.3)] sm:rounded-[24px]',
  },
  {
    src: '/images/hero/tech-maintenance.webp',
    alt: 'Facility maintenance technician carrying inspection clipboard against blue sky',
    outerClass:
      'z-[1] -ml-6 translate-y-[18%] rotate-[7deg] w-[var(--hero-card-edge-w)] sm:-ml-8 lg:-ml-10',
    surfaceClass:
      'rounded-[18px] border-[2.5px] border-white/95 shadow-[0_18px_36px_-12px_rgba(11,29,58,0.28)] sm:rounded-[22px]',
  },
] as const;

const TEAM_ROSTER_DISPLAY = [
  { name: 'Arjun Nair', key: 'arjun nair' },
  { name: 'Priya Sharma', key: 'priya sharma' },
  { name: 'Rohan Das', key: 'rohan das' },
  { name: 'Ananya Iyer', key: 'ananya iyer' },
  { name: 'Vikram Patel', key: 'vikram patel' },
] as const;

export default async function HomePage() {
  const user = await getCurrentUser();
  const isSignedIn = Boolean(user);

  return (
    <div className="min-h-screen bg-white text-[#0B1D3A]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#1D4ED8] focus:shadow-lg"
      >
        Skip to content
      </a>

      <LandingFilterProvider>
        <LandingMotionOrchestrator>
          <LandingNavbar
            user={user ? { name: user.name, role: user.role } : null}
          />

          <main id="main-content">
            {/* Section 1: 100svh Royal-to-Sky Hero matching reference composition, clouds, 5-card collage & curved white bottom */}
            <section
              data-hero-stage
              className="fsd-hero-sky fsd-hero-stage relative flex flex-col justify-between overflow-hidden"
            >
              {/* Multi-depth sunlit cumulus clouds layered seamlessly behind search bar and technician collage */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-[1] overflow-hidden select-none"
              >
                <div
                  data-hero-cloud-back
                  className="absolute inset-x-[-10%] bottom-0 top-[32%] opacity-55"
                  style={{
                    maskImage:
                      'linear-gradient(to bottom, transparent 0%, black 18%, black 78%, transparent 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, transparent 0%, black 18%, black 78%, transparent 100%)',
                  }}
                >
                  <Image
                    src="/images/hero/sky-clouds.webp"
                    alt=""
                    fill
                    priority
                    loading="eager"
                    sizes="110vw"
                    className="object-cover object-center brightness-105"
                  />
                </div>
                <div
                  data-hero-cloud-left
                  className="absolute inset-x-[-10%] bottom-0 top-[30%] opacity-95"
                  style={{
                    maskImage:
                      'radial-gradient(ellipse 68% 72% at 24% 52%, black 28%, transparent 74%)',
                    WebkitMaskImage:
                      'radial-gradient(ellipse 68% 72% at 24% 52%, black 28%, transparent 74%)',
                  }}
                >
                  <Image
                    src="/images/hero/sky-clouds.webp"
                    alt=""
                    fill
                    priority
                    loading="eager"
                    sizes="110vw"
                    className="object-cover object-left brightness-110"
                  />
                </div>
                <div
                  data-hero-cloud-right
                  className="absolute inset-x-[-10%] bottom-0 top-[36%] -scale-x-100 opacity-88"
                  style={{
                    maskImage:
                      'radial-gradient(ellipse 66% 70% at 24% 52%, black 28%, transparent 74%)',
                    WebkitMaskImage:
                      'radial-gradient(ellipse 66% 70% at 24% 52%, black 28%, transparent 74%)',
                  }}
                >
                  <Image
                    src="/images/hero/sky-clouds.webp"
                    alt=""
                    fill
                    priority
                    loading="eager"
                    sizes="110vw"
                    className="object-cover object-left brightness-105"
                  />
                </div>
              </div>

              {/* Centered Trust Laurels, Condensed Headline, Supporting Copy & Discovery Bar */}
              <div
                data-hero-copy
                className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center px-4 pt-[clamp(0.35rem,1.5svh,1.2rem)] text-center sm:px-8"
              >
                <LandingSecurityBadge />

                <h1
                  data-hero-headline
                  className="fsd-hero-title mt-[clamp(0.35rem,1.1svh,0.75rem)] text-white"
                >
                  <span className="block">Field dispatch,</span>
                  <span className="block">made easy.</span>
                </h1>

                <p
                  data-hero-subtitle
                  className="fsd-hero-subtitle mx-auto mt-[clamp(0.4rem,1.05svh,0.75rem)] max-w-[490px] text-[#EFF6FF]"
                >
                  Assign active technicians without overlap, track every visit
                  live, and close field work with verified parts and notes.
                </p>

                <div className="mt-[clamp(0.6rem,1.75svh,1.25rem)] w-full">
                  <LandingHeroDiscoveryControl isSignedIn={isSignedIn} />
                </div>
              </div>

              {/* Layered 5-card Technician Fan emerging from behind the curved white bottom transition */}
              <div
                data-hero-fan
                className="relative z-10 -mb-4 mt-[clamp(0.45rem,1.6svh,1.15rem)] flex min-h-0 flex-1 items-end justify-center px-2 sm:-mb-6 sm:px-6"
              >
                <div className="flex items-end justify-center">
                  {HERO_FAN_CARDS.map((card) => (
                    <div
                      key={card.src}
                      className={`relative shrink-0 ${card.outerClass}`}
                    >
                      <div data-hero-card-enter>
                        <div data-hero-card-parallax>
                          <div data-hero-card-float>
                            <div
                              className={`fsd-hero-card-surface overflow-hidden bg-[#93C5FD] ${card.surfaceClass}`}
                            >
                              <div className="aspect-[3/4] w-full">
                                <Image
                                  src={card.src}
                                  alt={card.alt}
                                  width={600}
                                  height={800}
                                  priority
                                  loading="eager"
                                  decoding="sync"
                                  className="h-full w-full object-cover object-top"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Smooth curved white hero boundary connecting cleanly to Section 2 */}
              <div
                aria-hidden="true"
                className="pointer-events-none relative z-20 h-[var(--hero-curve-h)] w-full shrink-0 rounded-t-[2rem] bg-white sm:rounded-t-[2.75rem] lg:rounded-t-[3.5rem]"
              />
            </section>

            {/* Section 2: Services dispatched daily */}
            <LandingServicesInteractiveShell isSignedIn={isSignedIn} />

          {/* Section 3: Warm Cream Surround + White Rounded 3-Step Card */}
          <section
            id="how-it-works"
            className="scroll-mt-20 bg-[#FFFBEB] px-4 py-16 sm:px-8 sm:py-20"
          >
            <div className="mx-auto max-w-6xl rounded-[2rem] border border-[#EAE4D2] bg-white p-6 shadow-sm sm:p-10">
              <div className="text-center">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#FEF08A] text-[#0B1D3A]">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2
                  data-reveal-heading
                  className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#0B1D3A] sm:text-5xl"
                >
                  Dispatch in 3 steps
                </h2>
                <p className="mx-auto mt-2 max-w-lg text-sm text-[#475569] sm:text-base">
                  A clear operational path from intake to verified site
                  sign-off.
                </p>
              </div>

              <div
                data-reveal-group
                className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12"
              >
                {/* Step 01 */}
                <article
                  data-reveal-item
                  className="flex flex-col justify-between lg:col-span-3"
                >
                  <div className="fsd-photo-frame relative h-56 overflow-hidden rounded-2xl border border-[#DCE6F5] bg-[#F5F8FD] sm:h-60">
                    <span className="absolute left-3 top-3 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white font-mono text-xs font-bold text-[#0B1D3A] shadow-sm">
                      01
                    </span>
                    <Image
                      src="/images/services/dispatch-coordinator.webp"
                      alt="Operations dispatcher logging and scheduling field work on a bright monitor"
                      width={880}
                      height={656}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="mt-4">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-sky-100 text-[#1D4ED8]">
                        <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="text-base font-bold text-[#0B1D3A]">
                        Log &amp; schedule job
                      </h3>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                      Capture site address, customer contact, priority level,
                      and target arrival window.
                    </p>
                  </div>
                </article>

                {/* Step 02 (Interactive Overlap Conflict Check with matching 02 badge & frame height) */}
                <article
                  data-reveal-item
                  className="flex flex-col justify-between lg:col-span-4"
                >
                  <LandingInteractiveStage />
                  <div className="mt-4">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FEF08A] text-[#0B1D3A]">
                        <Users className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="text-base font-bold text-[#0B1D3A]">
                        Assign without overlap
                      </h3>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                      Test busy versus open windows live and reassign atomically
                      with schedule versions.
                    </p>
                  </div>
                </article>

                {/* Step 03 (Wide finale visual aligned to identical height baseline) */}
                <article
                  data-reveal-item
                  className="flex flex-col justify-between lg:col-span-5"
                >
                  <div className="fsd-photo-frame relative h-56 overflow-hidden rounded-2xl border border-[#DCE6F5] bg-[#F5F8FD] sm:h-60">
                    <span className="absolute left-3 top-3 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white font-mono text-xs font-bold text-[#0B1D3A] shadow-sm">
                      03
                    </span>
                    <Image
                      src="/images/services/field-diagnostics.webp"
                      alt="Field technician performing equipment diagnostics during an on-site visit"
                      width={880}
                      height={656}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="mt-4">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="text-base font-bold text-[#0B1D3A]">
                        Execute &amp; close visit
                      </h3>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                      Technicians move from En Route to On Site to Completed
                      with parts used and mandatory closing notes.
                    </p>
                  </div>
                </article>
              </div>
            </div>
          </section>

          {/* Section 4: Warm Butter Glow Capabilities Section ("Why choose us" editorial layout) */}
          <section
            id="capabilities"
            className="fsd-butter-glow scroll-mt-20 bg-[#FFFBEB] px-4 py-16 sm:px-8 sm:py-24"
          >
            <div className="mx-auto max-w-6xl">
              <div className="text-center">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#FEF08A] text-[#0B1D3A]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2
                  data-reveal-heading
                  className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#0B1D3A] sm:text-5xl"
                >
                  Built for zero missed handoffs
                </h2>
                <p className="mx-auto mt-2 max-w-xl text-sm text-[#475569] sm:text-base">
                  Every route, assignment guard, and lifecycle rule stays
                  unified across office dispatch and field visits.
                </p>
              </div>

              <div
                data-reveal-group
                className="mt-12 grid grid-cols-1 items-start gap-8 lg:grid-cols-12"
              >
                {/* Left Column: Airy copy row + borderless rounded photo */}
                <div data-reveal-item className="space-y-6 lg:col-span-4">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-[#1D4ED8] shadow-xs">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#0B1D3A]">
                        Field Workspace Accountability
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                        Technicians see only their assigned jobs, lifecycle
                        transitions, parts ledger, and mandatory completion
                        notes.
                      </p>
                    </div>
                  </div>

                  <div className="fsd-photo-frame aspect-[4/3] overflow-hidden rounded-3xl bg-[#F5F8FD] shadow-md">
                    <Image
                      src="/images/services/inspection.webp"
                      alt="Technician logging structured safety inspection checklist on tablet"
                      width={880}
                      height={656}
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>

                {/* Center Column: Elevated white summary strip + two quiet airy copy rows */}
                <div data-reveal-item className="space-y-6 lg:col-span-4">
                  <div className="rounded-2xl border border-white/90 bg-white p-3 shadow-sm">
                    <div className="flex items-center justify-between gap-3 border-b border-[#DCE6F5] pb-2.5 text-xs">
                      <span className="font-semibold text-[#0B1D3A]">
                        Overlap Guard · Active Queue
                      </span>
                      <span className="rounded-full bg-[#FEF9C3] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#854D0E]">
                        HTTP 409 Ready
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-[#475569]">
                      <span>Live crew availability &amp; CSV audit export</span>
                      <Button
                        asChild
                        variant="primary"
                        size="sm"
                        className="shrink-0 rounded-lg"
                      >
                        <a href="#technicians">Meet Roster</a>
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-[#1D4ED8] shadow-xs">
                      <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#0B1D3A]">
                        Overlap conflict detection
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                        Blocks double-bookings at assignment time and surfaces
                        conflicting job windows immediately.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEF08A] text-[#0B1D3A] shadow-xs">
                      <History className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#0B1D3A]">
                        Versioned schedule locking
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                        Schedule versions bump cleanly on every update so late
                        alerts and bulk dispatch never go stale.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Right Column: Borderless rounded photo + emerald timeline block */}
                <div data-reveal-item className="space-y-6 lg:col-span-4">
                  <div className="fsd-photo-frame aspect-[4/3] overflow-hidden rounded-3xl bg-[#F5F8FD] shadow-md">
                    <Image
                      src="/images/services/hvac.webp"
                      alt="HVAC specialist verifying rooftop condenser pressure readings in clear daylight"
                      width={880}
                      height={656}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 shadow-xs">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#0B1D3A]">
                        Append-only visit timeline
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                        Every transition, replacement part quantity, and visit
                        note remains permanently auditable per work order.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section 5: Scalloped Butter-Yellow Capability Chip Band */}
          <LandingCategoryStrip isSignedIn={isSignedIn} />

          {/* Section 6: Meet Active Technicians (Clean edge-to-edge circular sky-blue crops) */}
          <section
            id="technicians"
            className="scroll-mt-20 bg-white px-4 py-16 sm:px-8 sm:py-24"
          >
            <div className="mx-auto max-w-6xl">
              <div className="text-center">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#FEF08A] text-[#0B1D3A]">
                  <Users className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2
                  data-reveal-heading
                  className="mt-3 font-display text-4xl font-extrabold tracking-tight text-[#0B1D3A] sm:text-5xl"
                >
                  Meet your active technicians
                </h2>
                <p className="mx-auto mt-2 max-w-lg text-sm text-[#475569] sm:text-base">
                  Rostered specialists coordinated cleanly across daily
                  windows.
                </p>
              </div>

              <div
                data-reveal-group
                className="mt-12 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5"
              >
                {TEAM_ROSTER_DISPLAY.map((member) => {
                  const profile = getTechnicianProfileVisual(member.key);
                  if (!profile) return null;
                  return (
                    <div
                      key={member.key}
                      data-reveal-item
                      className="flex flex-col items-center text-center"
                    >
                      <div className="aspect-square w-36 overflow-hidden rounded-full bg-gradient-to-b from-[#BAE6FD] to-[#E0F2FE] shadow-sm sm:w-44">
                        <Image
                          src={profile.avatarUrl}
                          alt={`${member.name}, ${profile.specialty}`}
                          width={400}
                          height={400}
                          className="h-full w-full object-cover object-top"
                        />
                      </div>
                      <h3 className="mt-4 text-base font-bold text-[#0B1D3A]">
                        {member.name}
                      </h3>
                      <p className="mt-0.5 text-xs font-medium text-[#475569]">
                        {profile.specialty}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 7: Final Cobalt CTA Banner (Single focused primary CTA) */}
          <section className="bg-white px-4 pb-16 sm:px-8 sm:pb-20">
            <div className="fsd-panel-cobalt mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 rounded-[2rem] px-6 py-10 text-center text-white shadow-lg sm:flex-row sm:px-12 sm:py-14 sm:text-left">
              <div className="max-w-xl">
                <h2
                  data-reveal-heading
                  className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl"
                >
                  Ready to run today’s dispatch?
                </h2>
                <p className="mt-2 text-sm text-[#EFF6FF] sm:text-base">
                  Open your role-authenticated workspace to manage schedules,
                  assignments, and live job updates.
                </p>
              </div>
              <Button
                asChild
                variant="butter"
                size="lg"
                className="shrink-0 rounded-xl"
              >
                <Link href="/dashboard">
                  {isSignedIn ? 'Open Dashboard' : 'Launch Workspace'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </section>
          </main>
        </LandingMotionOrchestrator>
      </LandingFilterProvider>

      {/* Midnight Navy Brand Footer */}
      <footer className="bg-[#0B1D3A] px-4 py-12 text-white sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-10 md:flex-row">
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5">
              <BrandMark tone="hero" size="md" />
              <span className="font-display text-xl font-extrabold tracking-tight text-white">
                Field Dispatch
              </span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">
              Coordinated scheduling, overlap protection, and append-only field
              job execution for Dispatchers and Technicians.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 text-sm sm:grid-cols-3">
            <div>
              <p className="font-semibold text-white">Dispatcher</p>
              <ul className="mt-3 space-y-2 text-[#CBD5E1]">
                <li>
                  <Link href="/dashboard" className="hover:text-[#FEF08A]">
                    Dashboard
                  </Link>
                </li>
                <li>
                  <Link href="/jobs" className="hover:text-[#FEF08A]">
                    All Jobs
                  </Link>
                </li>
                <li>
                  <Link href="/technicians" className="hover:text-[#FEF08A]">
                    Technicians
                  </Link>
                </li>
                <li>
                  <Link href="/bulk-dispatch" className="hover:text-[#FEF08A]">
                    Bulk Dispatch
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="font-semibold text-white">Field Team</p>
              <ul className="mt-3 space-y-2 text-[#CBD5E1]">
                <li>
                  <Link href="/my-jobs" className="hover:text-[#FEF08A]">
                    My Jobs
                  </Link>
                </li>
                <li>
                  <Link href="/alerts" className="hover:text-[#FEF08A]">
                    Late Alerts
                  </Link>
                </li>
                <li>
                  <a href="#capabilities" className="hover:text-[#FEF08A]">
                    Visit Verification
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="font-semibold text-white">Platform</p>
              <ul className="mt-3 space-y-2 text-[#CBD5E1]">
                <li>
                  <a href="#services" className="hover:text-[#FEF08A]">
                    Service Disciplines
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-[#FEF08A]">
                    3-Step Flow
                  </a>
                </li>
                <li>
                  <a href="#technicians" className="hover:text-[#FEF08A]">
                    Active Roster
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mx-auto mt-10 flex max-w-6xl flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-[#94A3B8] sm:flex-row">
          <span>Field Service Dispatch · Operations Platform</span>
          <span>Overlap-safe scheduling · HttpOnly JWT RBAC</span>
        </div>
      </footer>
    </div>
  );
}
