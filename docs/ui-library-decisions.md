# UI Library & Animation Evaluations

## 1. shadcn/ui (Radix Primitives)
Retained and expanded as the foundational UI primitive layer inside `apps/web/src/components/ui/`:
- Installed `@radix-ui/react-avatar` (`1.3.1`) and added `Avatar`, `AvatarImage`, and `AvatarFallback` (`apps/web/src/components/ui/avatar.tsx`) for technician profile consistency across the landing roster, AppShell user menu, Dispatch Board timeline columns, Technician Workload, Active Roster table, Job Directory crew badges (`JobsListClient`, `MyJobsClient`), `AssignmentModal`, and `JobNotesPanel`.
- Styled `button.tsx` (`primary`, `butter`, `hero`, `outline`, `destructive`), `badge.tsx` (`sky`, `butter`, `primary`, `success`, `warning`, `danger`), `card.tsx`, `input.tsx`, `select.tsx`, `dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx`, `dropdown-menu.tsx`, `popover.tsx`, `tooltip.tsx`, `command.tsx`, `table.tsx`, `progress.tsx`, and `tabs.tsx` directly on the cobalt/sky/butter/cream palette.

## 2. 21st.dev Adapted Patterns
- **`RadialGauge` (`apps/web/src/components/ui/radial-gauge.tsx`)**: SVG circular telemetry gauges integrated into `Today's Overview` inside `DispatcherDashboardClient.tsx` respecting `useReducedMotion()`.
- **KPI Divided Telemetry Strip**: Multi-column divided KPI strip inside `DispatcherDashboardClient.tsx` combining tinted icon pills and tabular numbers.

## 3. Motion (`motion/react`), Magic UI, Motion Primitives & Evaluated Heavy Libraries
- **Adopted**: Targeted micro-motion components (`SlidingNumber`, `AnimatedBackground`, `AnimatedBeam`, `DotPattern`, `SpotlightCard`) configured under root `<MotionConfig reducedMotion="user">` (`apps/web/src/components/Providers.tsx`) and `prefers-reduced-motion` CSS rules in `globals.css`.
- **Evaluated & Rejected**: Three.js / React Three Fiber / Spline / GSAP / Lottie / Rive were intentionally omitted because crisp SVG status rings, hardware-light motion transforms, and commercial photography achieve fast LCP (`0` runtime WebGL overhead) and immediate clarity for field-service operations.
