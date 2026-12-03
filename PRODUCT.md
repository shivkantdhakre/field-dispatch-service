# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Dispatchers (`DISPATCHER`):** Office operations coordinators planning daily schedules, triaging unassigned jobs, resolving technician schedule overlaps (`HTTP 409`), bulk-assigning active queues, monitoring running-late alerts, and exporting daily dispatch sheets.
- **Technicians (`TECHNICIAN`):** Field specialists working across HVAC, electrical, plumbing, facility cleaning, and safety audits on mobile phones and tablets who inspect their assigned schedule, progress visit status (`En Route` -> `On Site` -> `Completed`), record parts consumption, and append closing notes.

## Product Purpose

Field Service Dispatch coordinates customer work orders from intake through field completion without double bookings, lost handoffs, or cross-technician data exposure. It pairs a high-density operational dispatch board with a mobile-ready field execution workspace backed by NestJS, PostgreSQL, and Prisma.

## Positioning

Unlike generic project trackers or unvalidated calendar boards, Field Service Dispatch enforces transactional technician overlap prevention (`409 Conflict` with conflicting job references), optimistic schedule-version concurrency checks on job reassignments and late-alert dismissals, append-only immutable timelines, and server-enforced HTTP-only cookie RBAC across separate dispatcher and technician workspaces.

## Operating Context

- **Public entry (`/` & `/login`):** Daylight service brand showcase translating directly into role-authenticated operations sign-in without fake e-commerce checkouts or ungrounded SaaS tropes.
- **Dispatch office (`1280px`–`1440px` desktop & tablet):** KPI telemetry, live unassigned queue, hourly technician schedule timeline, technician workload bars without email exposure, radial completion overview, 14-day completions, bulk assignment, and CSV export (`Asia/Kolkata` / configured business timezone).
- **Field execution (`390px`–`768px` mobile/tablet):** Spotlight card highlighting `"Next Active Visit"` with one-click address copy, prioritized visit list, status lifecycle actions, parts ledger, and completion-note validation.

## Capabilities and Constraints

- Zero backend, Prisma schema, DTO, session cookie, CSRF/proxy, or RBAC contract modifications (`apps/api/src` and `apps/api/prisma/schema.prisma` remain untouched).
- Strict DTO parity in every form (`customerName <= 200`, `siteAddress <= 500`, `workDescription <= 4000`, `estimatedDurationMinutes` `1..1440`, positive numeric part quantities).
- Real BFF relative `/api/*` API integrations only; no GIS coordinates/map backend exists, so no fabricated map views or synthetic billing workflows may be introduced.
- Unassigned or unauthorized technician requests to `/jobs/[id]` render `Job Unavailable` without exposing restricted job data.

## Brand Commitments

- **Product Name:** Field Service Dispatch
- **Visual System:** Royal cobalt (`#1D4ED8`), clear sky blue (`#E0F2FE` / `#D6EEFE`), soft butter yellow (`#FDE047` / `#FEF9C3`), warm off-white cream canvas (`#FAF8F2`), white card surfaces (`#FFFFFF`), and deep midnight navy ink/footer (`#0B1D3A`) guided by the primary reference visual identity and Direction 1 dispatcher workspace layout.
- **Prohibited Visual Directions:** No purple/violet SaaS gradients, no unrelated forest-green palettes, and no decorative card stacking or generic uppercase eyebrow kickers above headings.

## Evidence on Hand

- Photorealistic WebP assets tailored per discipline and active roster under `apps/web/public/images/{hero,services,team}/*.webp` mapped cleanly via `apps/web/src/lib/technician-avatars.ts`.
- Geometric SVG `BrandMark` (`apps/web/src/components/BrandMark.tsx`) and app favicon (`apps/web/src/app/icon.svg`) plus custom vector state illustrations (`apps/web/src/components/illustrations/DispatchVisuals.tsx`).
- Seeded demo roster (`Meera Deshmukh`, `Arjun Nair`, `Priya Sharma`, `Rohan Das`, `Ananya Iyer`, `Vikram Patel`) defined in `apps/api/prisma/demo-dataset.ts`.
- No customer testimonials, billing metrics, or geolocation tracking exist; copy omits fabricated quotes, counts, and prices.

## Product Principles

- **Operational truth first:** Every badge, counter, alert, and chart reflects live server state (`no-store`).
- **Conflict-safe coordination:** Overlap conflicts, stale schedule versions, and transition prerequisites surface actionable recovery controls (`Refresh job`, conflicting job links) instead of generic errors.
- **Unified across roles:** Marketing site, dispatcher command board, and field technician screens share one cohesive typography, color hierarchy, and interaction cadence.
- **Restraint over ornament:** Clean alignment, hairline borders, and tabular monospace figures replace nested borders, heavy drop shadows, and gratuitous 3D scenes.

## Accessibility & Inclusion

- WCAG AA contrast maintained across all text, inputs, badges, and cobalt gradient panels (`.fsd-panel-cobalt`).
- Keyboard navigation with skip link, `focus-visible` outlines, Escape-dismissible dialogs/drawers, `⌘K`/`Ctrl+K` Command Palette, `0px` horizontal overflow (`320px`–`1440px`), RTL compatibility, and full `prefers-reduced-motion` support (`<MotionConfig reducedMotion="user">`).
