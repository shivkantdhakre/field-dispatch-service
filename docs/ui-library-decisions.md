# UI Library & Animation Evaluations

## 1. shadcn/ui (Radix Primitives)
Retained and expanded as the foundational UI primitive layer inside `apps/web/src/components/ui/`:
- Installed `@radix-ui/react-avatar` (`1.3.1`) and added `Avatar`, `AvatarImage`, and `AvatarFallback` (`apps/web/src/components/ui/avatar.tsx`) for technician profile consistency across the landing roster, AppShell user menu, Dispatch Board timeline columns, Technician Workload, Active Roster table, Job Directory crew badges (`JobsListClient`, `MyJobsClient`), `AssignmentModal`, and `JobNotesPanel`.
- Styled `button.tsx` (`primary`, `butter`, `hero`, `outline`, `destructive`), `badge.tsx` (`sky`, `butter`, `primary`, `success`, `warning`, `danger`), `card.tsx`, `input.tsx`, `select.tsx`, `dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx`, `dropdown-menu.tsx`, `popover.tsx`, `tooltip.tsx`, `command.tsx`, `table.tsx`, `progress.tsx`, and `tabs.tsx` directly on the cobalt/sky/butter/cream palette.

## 2. 21st.dev Adapted Patterns
- **`RadialGauge` (`apps/web/src/components/ui/radial-gauge.tsx`)**: SVG circular telemetry gauges actively integrated into `Today's Overview` inside `DispatcherDashboardClient.tsx`, respecting `useReducedMotion()`.
- **KPI Divided Telemetry Strip**: Multi-column divided KPI strip inside `DispatcherDashboardClient.tsx` combining tinted icon pills and tabular `SlidingNumber` counters.

## 3. GSAP Choreography, Lenis & Motion (`motion/react`)
- **Adopted (Landing Motion Stack in `LandingMotionOrchestrator.tsx`)**: `gsap`, `ScrollTrigger`, `SplitText`, `@gsap/react` (`useGSAP`), and `lenis` synchronized to `gsap.ticker` for coordinated page-load choreography, overflow-hidden masked word reveals (`yPercent: 110 -> 0`), staggered 5-card fan entrances, subtle idle card float & fine-pointer cursor parallax, differentiated ambient cloud drift, and scrubbed/once `ScrollTrigger` transitions, all wrapped in `gsap.matchMedia('(prefers-reduced-motion: no-preference)')`.
- **Adopted (Spring & Micro-Motion Components)**: `AnimatedBeam`, `AnimatedBackground` (used in `LandingInteractiveStage` Step 02 toggle & `BreakUiHarnessClient`), `SlidingNumber`, `DotPattern`, and `motion/react` spring press/hover feedback in `LandingNavbar` & `LandingDiscoveryBar` under root `<MotionConfig reducedMotion="user">` (`apps/web/src/components/Providers.tsx`).
- **Evaluated & Omitted**: Three.js / React Three Fiber / Spline / Lottie / Rive remain omitted to keep initial LCP fast (`0` runtime WebGL overhead) while preserving crisp SVG rings, GSAP GPU transforms, and photography.
