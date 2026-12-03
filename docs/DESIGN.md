# Field Service Dispatch — Design System & Operational Reference

> Canonical Stitch/Impeccable token specification lives at [DESIGN.md](../DESIGN.md) with extended sidecar metadata in [.impeccable/design.json](../.impeccable/design.json).

## 1. Visual Direction & Palette
The redesign unifies the **primary visual reference landing page** (royal cobalt `#1D4ED8` to sky blue `#D6EEFE`, warm cream canvas `#FAF8F2`, pure white surfaces `#FFFFFF`, soft butter-yellow highlights `#FEF08A` / `#FDE047`, and midnight navy `#0B1D3A` typography/footer) with **Direction 1's operational dispatcher workspace** (light navigation rail, two-panel Unassigned Queue + Technician Daily Timeline Dispatch Board, circular RadialGauge cards, and focused Technician field spotlight).

| Token | Hex Value | Usage |
| --- | --- | --- |
| Primary Cobalt | `#1D4ED8` | Primary CTAs, active workspace indicators, progress bars, link accents |
| Cobalt Hover | `#1740B8` | Primary hover states |
| Secondary Sky Soft | `#E0F2FE` / `#CFEBFD` | Supporting status chips, secondary role badges, gauge tracks |
| Butter Highlight | `#FDE047` / `#FEF9C3` | Section chips, scalloped capability strip, Highest Load / Next Visit accents |
| Warm Cream Canvas | `#FAF8F2` | Application background canvas and editorial glow transitions (`#FFFBEB`) |
| Elevated White Surface | `#FFFFFF` | Single-layer bordered cards (`1px solid #DCE6F5`), dialogs, timeline cells |
| Midnight Navy Ink | `#0B1D3A` | Headings, table titles, dark footer background |
| Secondary Ink | `#475569` / `#64748B` | Captions, metadata labels, helper copy |

## 2. Typography
Loaded locally via `@fontsource-variable/oswald`, `@fontsource/barlow-condensed`, `@fontsource-variable/onest`, and `@fontsource-variable/jetbrains-mono` in `apps/web/src/app/layout.tsx`:
- **Hero Display (`--font-hero`)**: `Oswald Variable` (weight 600, fluid `clamp(2.3rem–5.8rem)`) for the landing hero headline matching the condensed reference composition.
- **Display (`--font-display`)**: `Barlow Condensed` (weights 600, 700, 800) for section headings, dashboard headers, and KPI counts.
- **Body (`--font-sans`)**: `Onest Variable` (weights 100–900) for readable operational UI controls and descriptions.
- **Monospace (`--font-mono`)**: `JetBrains Mono Variable` (weights 100–800) with `.tabular-nums` for short job IDs, timestamps, durations, part quantities, and schedule versions.

## 3. Product Surfaces
- **Landing (`/`)**: Saturated azure-to-sky hero gradient (`.fsd-hero-sky`) locked cleanly into a `100svh` first viewport with sticky-on-scroll `LandingNavbar`, symmetrical laurel trust indicator, `Oswald` condensed headline revealed via GSAP `SplitText`, two-slot bordered white discovery bar (`LandingHeroDiscoveryControl`), 3-layer cumulus cloud depth (`sky-clouds.webp`), fanned 5-card hero technician collage anchored behind the smooth curved white bottom transition, GSAP + `ScrollTrigger` + `Lenis` motion choreography, asymmetric `"Services dispatched daily"` grid, `"Dispatch in 3 steps"` with live Step 02 overlap conflict check (`LandingInteractiveStage`), `"Built for zero missed handoffs"`, scalloped butter-yellow capability chip strip, circular sky-blue active technician roster, high-contrast cobalt CTA banner (`.fsd-panel-cobalt`), and midnight-navy footer.
- **Authentication (`/login`)**: Crisp warm-cream backdrop hosting a dual-panel auth card with `.fsd-panel-cobalt` context rail and validated email/password sign-in form.
- **App Shell (`AppShell.tsx`)**: Fixed light sidebar (`#FFFFFF`, `#DCE6F5` border), active sky/cobalt pill, live late-alert badge (`alerts-nav-badge`), mobile `Sheet` drawer, `⌘K` Command Palette, and `Avatar`-enabled account dropdown.
- **Dispatcher Dashboard (`DispatcherDashboardClient.tsx`)**:
  - 5-column KPI telemetry strip (`kpi-active-jobs`, `kpi-unassigned-jobs`, `kpi-in-progress`, `kpi-completed-today`, `kpi-late-jobs`).
  - Interactive two-panel **Dispatch Board**: live `Unassigned Jobs` panel with inline `Assign` -> `AssignmentModal` on the left; hourly `Technician Schedule` grid on the right with date switching, priority filter, and click-to-schedule `+` slot links (`/jobs/new?date=...&time=...`). Note: Backend has no GIS/map model (`Job.siteAddress` is plain text), so no fabricated map is rendered.
  - Lower operational strip pairing `Technician Workload` (`Avatar` + progress bars, zero email leakage) with `Today's Overview` (`RadialGauge` indicators + `status-breakdown-*` rows), followed by the 14-day histogram and CSV export control.
- **Technician Experience (`TechnicianDashboardClient.tsx`, `MyJobsClient.tsx`, `/jobs/[id]`)**: Private tenant-scoped workspace highlighting a `"Next Active Visit"` mobile-ready action spotlight (one-click Copy Address + `"Update Visit"` primary button) cleanly above non-duplicate upcoming assignments, plus step-by-step lifecycle transitions, parts usage ledger, and immutable job notes.
