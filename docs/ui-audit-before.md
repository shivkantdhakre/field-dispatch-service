# Pre-Redesign UI/UX Audit (`docs/ui-audit-before.md`)

**Branch:** `ui/complete-redesign` (branched from `main` @ `38ec128`)  
**Scope:** Complete pre-redesign inspection of `apps/web/src/**`, existing Playwright browser E2E specs (`apps/web/e2e/**`), and `57` baseline Chromium screenshots captured against isolated `field_service_dispatch_test` across `1440x900`, `1280x800`, `1024x768`, `768x1024`, and `390x844` (plus live `pnpm --filter web test:e2e` baseline run: `4 passed`).

---

## 1. Executive Summary of Current Visual State

The existing UI is functionally thorough—authentication, role-based routing, scheduling conflict resolution, optimistic concurrency conflict recovery, bulk dispatch, CSV streaming, and running-late alerts all work reliably. Visually and experientially, however, it reads like a first-pass Tailwind v4 wireframe:

- **Zero visual identity or domain presence:** `apps/web/package.json` contains only `next`, `react`, and `react-dom` with **zero icon libraries (`svgCount: 0` across every baseline capture)**, **no custom font configuration (`next/font` unused)**, no favicon/product mark, and no illustrations or domain visual assets.
- **Generic container repetition:** Nearly every page stacks identical `rounded-xl border border-slate-200 bg-white` boxes on `#f8fafc` (`bg-slate-50`), making urgent operational alerts, KPI summaries, forms, filter panels, and read-only metadata visually compete at the same weight.
- **Severe responsive & table clipping defects:** Wide horizontal multi-column HTML tables overflow inside card wrappers even on **1440x900** (`Actions` column on `/jobs` clipped out of viewport; `/jobs` on `1024x768` clips `Duration`, `Priority`, `Status`, `Technicians`, and `Actions`; `/jobs` and `/my-jobs` on `390x844` hide everything after `Customer & Site`, forcing horizontal table scrolling inside mobile viewports). On `390x844`, the 14-day dashboard trend chart (`min-w-[640px]`) only reveals 7 of 14 days without scrolling.
- **Developer/schema jargon in user-facing copy:** Users see raw model & column identifiers in the UI such as `scheduledStartAt + estimatedDurationMinutes`, `Non-archived in UNASSIGNED`, `Non-archived EN_ROUTE or ON_SITE`, and `Grouped by job completion timestamp (completedAt)`, plus grammar glitches (`1 running-late job require dispatcher review`).
- **Accessibility & interaction rough edges:** No skip-to-content link, no `not-found.tsx` or `error.tsx` boundary styling, raw browser `<select>` / `<input type="date">` spacing inconsistencies, unconfirmed destructive/archive button triggers inline in dense table rows, and missing focus/motion transitions cleanly bounded by reduced-motion preferences.

---

## 2. Route, Role & Component Matrix (Baseline)

| Route | Auth & Role Gate | Redirects / Concealment | Primary Components | BFF API Endpoints Used |
|---|---|---|---|---|
| `/` | Public | Redirects `/dashboard` if authenticated | `apps/web/src/app/page.tsx` | SSR `getCurrentUser()` (`GET /auth/me`) |
| `/login` | Public | Redirects `/dashboard` if authenticated | `LoginForm` | `POST /api/auth/login` |
| `/dashboard` | Authenticated | Redirects `/login` if unauthenticated | `AppShell`, `DispatcherDashboardClient` (`DISPATCHER`) or `TechnicianDashboardClient` (`TECHNICIAN`) | `GET /api/dashboard/summary` (dispatcher), `GET /api/my-jobs` (technician), `GET /api/reports/daily-dispatch.csv` (dispatcher) |
| `/jobs` | `DISPATCHER` only | `TECHNICIAN` -> `/my-jobs` | `AppShell`, `JobsListClient`, `DailyCsvExportControl`, `AssignmentModal`, `ConflictAlert` | `GET /api/jobs`, `GET /api/technicians`, `POST /api/jobs/bulk-assign`, `POST/PATCH/DELETE /api/jobs/[id]/assignments`, `PATCH /api/jobs/[id]/archive|restore`, `GET /api/reports/daily-dispatch.csv` |
| `/jobs/new` | `DISPATCHER` only | `TECHNICIAN` -> `/my-jobs` | `AppShell`, `JobForm` (`mode="create"`) | `POST /api/jobs` |
| `/jobs/[id]` | `DISPATCHER` or assigned `TECHNICIAN` | Non-assigned / cross-tech renders `"Job Unavailable"` (`404` concealed) | `AppShell`, `JobDetailClient`, `JobDetailActions`, `JobLifecyclePanel`, `AssignmentModal`, `ConflictAlert`, `JobPartsPanel`, `JobNotesPanel`, `JobTimelinePanel` | `GET /api/jobs/[id]`, `PATCH /api/jobs/[id]/status`, `POST/PATCH/DELETE /api/jobs/[id]/assignments`, `GET/POST /api/jobs/[id]/parts`, `GET /api/jobs/[id]/events`, `POST /api/jobs/[id]/notes`, `PATCH /api/jobs/[id]/archive|restore` |
| `/jobs/[id]/edit` | `DISPATCHER` only | `TECHNICIAN` -> `/my-jobs`; archived renders `"Job Cannot Be Edited"` | `AppShell`, `JobForm` (`mode="edit"`) | `PATCH /api/jobs/[id]` |
| `/technicians` | `DISPATCHER` only | `TECHNICIAN` -> `/my-jobs` | `AppShell`, SSR page (`technicians/page.tsx`) | SSR `GET /technicians` |
| `/bulk-dispatch` | `DISPATCHER` only | `TECHNICIAN` -> `/my-jobs` | `AppShell`, `JobsListClient` (`initialBulkMode={true}`) | Same as `/jobs` |
| `/alerts` | `DISPATCHER` only | `TECHNICIAN` -> `/my-jobs` | `AppShell`, `LateAlertsClient` | `GET /api/late-alerts`, `POST /api/late-alerts/[jobId]/dismiss` |
| `/my-jobs` | `TECHNICIAN` only | `DISPATCHER` -> `/jobs` | `AppShell`, `MyJobsClient` | `GET /api/my-jobs` |

> **Critical BFF / Security Boundary:** All browser API traffic goes exclusively through same-origin `/api/*` Route Handlers in `apps/web/src/app/api/**` using the `HttpOnly` `fsd_access_token` cookie. Zero tokens live in `localStorage`/`sessionStorage`/`document.cookie`.

---

## 3. Forensically Observed Visual & UX Issues (from Baseline Screenshots & Code)

### A. Layout, Shell & Navigation
1. **Unbranded sidebar header & awkward badge (`AppShell.tsx`):** `Dashboard` displays an opaque dark `"Overview"` pill (`bg-slate-800 text-slate-300`), while `Alerts` uses a bright circle badge. Mobile `<lg` uses a bare text `"Menu"` button instead of an accessible drawer with hamburger icon, backdrop transition, focus trapping, and close affordance.
2. **Public `/` & `/login` entry pages (`01-landing__1440x900.png`, `02-login__1440x900.png`):** Single unbranded white card centered in empty grey canvas; looks indistinguishable from an unstyled starter template and gives dispatchers/technicians no visual orientation.

### B. Tables, Grids & Narrow Viewport Clipping
3. **`/jobs` `Actions` column clipped at `1440x900` (`04-disp-jobs__1440x900.png`):** Because sidebar occupies `256px` and table columns use wide horizontal padding (`px-4`), the rightmost `Actions` column (`View`, `Assign`, `Edit`, `Archive`) sits outside the visible scroll area even at `1440px` desktop width.
4. **`/jobs` severely clipped at `1024x768` & `390x844` (`04-disp-jobs__1024x768.png`, `04-disp-jobs__390x844.png`):** At `1024px`, `Duration`, `Priority`, `Status`, `Technicians`, and `Actions` require horizontal scrolling inside the table card. On mobile `390x844`, the table shows only `Checkbox` + `REF` + partial `Customer & Site`, making row inspection and actions tedious.
5. **`/my-jobs` unusable without horizontal panning on `390x844` (`12-tech-my-jobs__390x844.png`):** Field technicians predominantly access `/my-jobs` on mobile/tablet devices, yet on `390px` only `REF` and truncated `Customer & Site` are visible without swiping sideways to reach `Scheduled`, `Priority`, `Status`, and `View`.
6. **Filter bar label wrapping (`04-disp-jobs__1024x768.png`):** Multi-line uppercase labels (`SCHEDULED FROM (ASIA/KOLKATA)`) force vertical input misalignment next to single-line labels (`DIRECTION`, `SORT BY`).
7. **`Parts Used` table clipped on mobile (`13-tech-job-detail__390x844.png`):** `RECORDED BY` and `RECORDED AT` spill off the right side of the card on `390px`.

### C. Dashboard & Data Visualization
8. **Dashboard action row wrapping (`03-disp-dashboard__1440x900.png`):** Five sibling bordered buttons (`All Jobs`, `Create Job`, `Technicians`, `Bulk Dispatch`, `Refresh`) wrap `Refresh` alone onto a second row at `1440px`, creating awkward asymmetry alongside the header block.
9. **Uniform KPI card hierarchy (`03-disp-dashboard__1440x900.png`):** All five KPI tiles share nearly identical geometry despite different operational urgency; `LATE JOBS` relies on a washed pink tint without an alerting icon or structured escalation affordance.
10. **Schema/code identifiers in copy & grammar bug (`03-disp-dashboard`):** `"1 running-late job require dispatcher review"` (missing singular verb agreement `"requires"`) and `"derived scheduledStartAt + estimatedDurationMinutes"`, `"Non-archived in UNASSIGNED"`, `"Non-archived EN_ROUTE or ON_SITE"`, and `"completedAt"` expose TypeScript/DB column identifiers directly to dispatchers.
11. **14-Day Completion Trend chart clipping on mobile (`03-disp-dashboard__390x844.png`):** `min-w-[640px]` forces horizontal overflow inside the chart container on mobile (`11-19`..`11-25` shown, `11-26`..`12-02` scrolled out of view) with flat gray placeholders that give weak active/zero visual differentiation and zero hover/focus day detail readouts.

### D. Job Detail, Forms, Modals & Empty States
12. **Flat single-column detail monotony (`09-disp-job-detail__1440x900.png`):** At `1440x900`, `Job Lifecycle`, `Parts Used`, `Job Notes`, and `Immutable Timeline` each occupy full single-column cards (`max-w-5xl`), causing excessive vertical scroll (~2100px+) instead of pairing primary operational workflow/details with live audit notes & timeline cleanly on wide screens.
13. **Status & Priority badges depend subtly on pale tints (`JobBadges.tsx`):** `NORMAL`, `HIGH`, `URGENT`, `Unassigned`, `Assigned`, `En Route`, `On Site`, `Completed` rely solely on small text pills without distinctive semantic icons/shapes for rapid colour-blind scanning.
14. **Inline archive without confirmation (`JobsListClient.tsx` / `JobDetailActions.tsx`):** Clicking `Archive` immediately executes `PATCH /archive` in one accidental tap on dense table rows without confirmation, whereas bulk assign uses a modal dialog.
15. **Generic empty & error containers:** `No jobs found`, `No assigned jobs`, `No active running-late alerts`, and `Job Unavailable` use plain centered paragraphs with no custom SVG illustrations, icon hierarchy, or clear recovery visual cues.

---

## 4. Regression & E2E Contract Checklist (Must Preserve 100%)

Every existing test locator, ARIA landmark, API call semantics, and security guarantee verified across `session3-browser.spec.ts`, `session4-browser.spec.ts`, and `session5-browser.spec.ts` must continue to pass without weakening assertions:

1. **Authentication & Shell (`AppShell`, `LoginForm`):**
   - `/login` labels: `Email address`, `Password` (`exact: true`), button `Sign in` / `Signing in...`, error in `role="alert"`.
   - Navigation landmark: `role="navigation"` with `aria-label="Primary navigation"` (`<nav>`).
   - Dispatcher links: `Dashboard`, `All Jobs`, `Technicians`, `Bulk Dispatch`, `Alerts` (with `[data-testid="alerts-nav-badge"]` always rendering the numeric badge text `'0'`, `'1'`, `'2'`, etc. matching active alerts count, refreshing cleanly on `focus` via `/api/late-alerts?page=1&pageSize=1`).
   - Technician links: `Dashboard`, `My Jobs` only (`Bulk Dispatch`, `Alerts`, `[data-testid="alerts-nav-badge"]` MUST NOT render for technicians).
   - User menu button matching `/<User Name>/` opening `role="menu"` with `role="menuitem"` `Sign out`.
2. **Dispatcher Dashboard (`DispatcherDashboardClient`):**
   - `data-testid="kpi-active-jobs"`, `kpi-unassigned-jobs`, `kpi-in-progress`, `kpi-completed-today`, `kpi-late-jobs`.
   - `data-testid="status-breakdown-UNASSIGNED"`, `ASSIGNED`, `EN_ROUTE`, `ON_SITE`, `COMPLETED`.
   - Region `Technician Workload` (`aria-labelledby` / accessible region name `'Technician Workload'`) showing `<count> active job(s)` including `0 active jobs` technicians and **never** exposing technician `@` emails.
   - Exactly `14` elements with `data-testid="completion-day-bucket"`, attributes `data-date="YYYY-MM-DD"` and `data-count="<n>"`.
3. **Technician Dashboard & My Jobs (`TechnicianDashboardClient`, `MyJobsClient`):**
   - Heading `Field Workspace` on technician `/dashboard`; section heading `My Active Assigned Jobs`; zero global metrics/alerts/other tech names.
   - `/my-jobs` displays `"<Name> (You)"`, zero `Create Job` / `Assign` controls, row locator / accessible `View` link, and empty state `'No assigned jobs'` + `'You do not have any active jobs assigned right now.'`.
4. **Jobs Queue, Search, Bulk Dispatch & CSV (`JobsListClient`, `DailyCsvExportControl`):**
   - Labels: `Search jobs`, `Filter by status`, `Filter by priority`, `Sort by`, `Sort direction`, `Include archived`, button `Clear all filters`, pagination buttons `Previous` / `Next`, text `Total matches: N` and `(Page X of Y)`, empty state `No jobs found`.
   - Note on `<tr>` locators in Playwright (`session3`/`session5`): E2E tests query `page.locator('tr', { hasText: ... })`, `locator('tbody tr')`, `getByRole('button', { name: 'Assign' })`, `getByRole('link', { name: 'View' })`. Therefore desktop/tabular table rows MUST remain standard `<table>` rows (or if mobile cards are introduced strictly `<md`, never render duplicate hidden/matching `<tr>` elements or conflicting `Assign`/`View` duplicate nodes inside the same accessible DOM when visible!). In fact, keeping a single responsive table/adaptive card or CSS-media `hidden md:table-row` vs properly scoped responsive structure must be verified so Playwright desktop (`1280x720`) queries find exact unique table rows!
   - Bulk bar: `data-testid="bulk-dispatch-bar"`, `data-testid="bulk-selection-count"` (`"X / 50 selected"`), checkbox `Select all visible eligible jobs`, select label `Select technician for bulk assignment`, button `Bulk Assign Selected`, confirmation dialog `role="dialog"` named `'Confirm bulk technician assignment'` with `Confirm Bulk Assignment`, results `data-testid="bulk-assign-results"` (`Total`, `Succeeded`, `Failed`, `data-testid="bulk-result-${jobId}"`).
   - Bulk dispatch heading `Bulk Dispatch` on `/bulk-dispatch`.
   - CSV: input `Dispatch export date`, button `Export CSV`, downloads `dispatch-YYYY-MM-DD.csv` from `/api/reports/daily-dispatch.csv`.
5. **Technicians Directory (`/technicians`):**
   - Column header `Account Status` (`getByRole('columnheader', { name: 'Account Status' })`), active accounts only, must NEVER say `"Availability Status"`.
6. **Late Alerts (`/alerts`):**
   - `data-testid="late-alert-card-${jobId}"` with `Dismiss` button, `Schedule vN`, `409` message regex `/Job schedule version changed \(expected v1, current v2\)/i`, empty state `'No active running-late alerts'`.
7. **Job Detail, Assignment Modal, Lifecycle, Parts, Notes, Timeline:**
   - Error/404 concealment heading: `'Job Unavailable'`, technician back link `/Back to My Jobs/`.
   - Assignment: button `Manage` -> `role="dialog"`, select `Select technician to assign`, button `Assign Technician`, `Replace` -> select `Replacement technician for <name>` -> `Confirm Replace`, `Remove` -> `Confirm Remove`, `Assigned Technicians (N)`, `li` per assigned technician (`locator('li', { hasText: ... })`), `Close`.
   - Conflict: `role="alert"` inside modal with `Scheduling Conflict`, conflicting job link, `Refresh job` button.
   - Sections by heading: `section` with heading `'Job Lifecycle'`, `'Parts Used'` (`Parts Used (N)`, `Showing X of Y`, `Load older parts`, `Part Name`, `Quantity`, `Record Part`, `tbody tr td:first-child` ordered oldest->newest? wait: `session4-browser.spec.ts` asserts `partNames[0] === 'Part 001'` and `partNames[104] === 'Part 105'` — exact DOM row order MUST be preserved!), `'Job Notes'` (`Job Notes (N)`, `Showing X of Y`, `Load older notes`, `article p` ordered with `noteTexts[0] === 'Note 001'`, `noteTexts[104] === 'Note 105'`, label `Add Note`, button `Add Note`), `'Immutable Timeline'` (`Load older events`, `#N`, event labels `'Technician started travel'`, `'Technician arrived on site'`, `'Part recorded'`, `'Note added'`, `'Job completed'`).
   - Lifecycle buttons: `Start Travel`, `Mark On Site`, `Complete Job`, label `Completion Note`, `Confirm Completion`, `'Job Completed'`, `409` heading `'Lifecycle Update Rejected'` + `Refresh job` inside `role="alert"`.
8. **Zero runtime/console/hydration hygiene:** No `pageerror`, no `console.error` on normal flows, no leaked backend URLs, no `localStorage`/`sessionStorage` tokens.
