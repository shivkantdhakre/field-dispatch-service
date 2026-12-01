# UI/UX Redesign QA Report (`docs/ui-qa-report.md`)

**Branch:** `ui/complete-redesign` (branched from `main` @ `38ec128`)  
**Scope:** End-to-end visual, responsive, accessibility, security-boundary, and regression verification across all redesigned screens in `apps/web/src/**` against the untouched NestJS backend (`apps/api/src/**`) and PostgreSQL schema (`apps/api/prisma/schema.prisma`).

---

## 1. Visual & Layout Audit (5 Viewports, Before vs. After)

57 automated Playwright screenshots were captured in Chromium against isolated local `field_service_dispatch_test` both before (`baseline/`) and after (`after/`) the redesign across all 5 required viewports (`1440x900`, `1280x800`, `1024x768`, `768x1024`, `390x844`), and inspected directly.

### Telemetry Comparison (`after/report.json`)

| Metric | Baseline | Post-Redesign Final |
|---|---:|---:|
| Captures across all routes & viewports | `57` | `57` |
| Horizontal page overflow (`scrollWidth > innerWidth`) | `0` (`0` pages, internal table clipping existed) | `0` (`0` pages, internal card/table clipping resolved) |
| Broken images (`naturalWidth === 0`) | `0` | `0` |
| Uncaught `pageerror` exceptions | `0` | `0` |
| Unexpected console errors | `0` (2 expected 401/409 negatives) | `0` (2 expected 401/409 negatives) |

### Key Before -> After Visual Fixes Verified via Screenshot Inspection

| Area / Route | Baseline Issue (`docs/ui-audit-before.md`) | Redesigned Resolution Verified |
|---|---|---|
| `/` Landing & `/login` | Unbranded grey boxes; no domain art, custom fonts, or brand mark | Split hero with bespoke illustration (`public/images/dispatch-ops-hero.jpg`), SVG `BrandMark`, Plus Jakarta Sans + JetBrains Mono self-hosted typography, password show/hide toggle, crisp invalid-credential alert banner (`02b-login-error__1440x900.png`) |
| `AppShell` (`1024x768`..`1440x900`, `390x844`) | Unbranded dark rail, `"Overview"` pill clutter, plain `"Menu"` text button | Navy operations sidebar (`#0E1726`) with role badge (`Dispatcher` / `Technician`), Lucide icons, live late-alert count badge, user account dropdown, skip-to-content link, and Radix mobile slide-over drawer (`Escape` + outside-click dismissal) |
| `/dashboard` Dispatcher | Action buttons wrapped onto 2 lines (`Refresh` orphaned); flat KPI cards; raw field names (`scheduledStartAt`, `completedAt`, `"1 running-late job require"`); 14-day chart cropped to 7 days on `390x844` | Clean single-row action bar, grammar-fixed late escalation banner (`"1 running-late job requires dispatcher review"`), semantic KPI hierarchy, plain operational copy, 14-day trend switching cleanly from `14` columns (`md+`) to `7x2` (`390x844`) with clickable/focusable day details (`03-disp-dashboard__390x844.png`) |
| `/jobs` & `/bulk-dispatch` | Desktop `Actions` clipped on `1024x768` / `1440x900`; filter labels misaligned; instant unconfirmed inline archive button | Filter bar switches to `grid-cols-3` at `1024px` (`lg:grid-cols-3 xl:grid-cols-5`); single-DOM table (`xl:table` above `1280px`, stacked cards `< 1280px`) eliminates clipping at `1024x768` and `390x844` without breaking strict Playwright selectors (`04-disp-jobs__1024x768.png`, `04-disp-jobs__1280x800.png`, `04-disp-jobs__1440x900.png`) |
| `/jobs/[id]` Detail | Single vertical stack >2100px; `Parts Used` table clipped on `390x844`; `Unassigned` stepper pill truncated to `Unassig...` at `768x1024` & `1024x768` | Asymmetric workspace layout on `lg+` (details/lifecycle/parts/notes left, assignments/metadata/timeline right), `sm:grid-cols-3 xl:grid-cols-5` lifecycle pills untruncated (`09-disp-job-detail__1024x768.png`), stacked `Parts Used` rows on mobile |
| `/my-jobs` Technician | Multi-column table clipped `ASSIGNED CREW` & `View` at `768x1024` & `390x844` | Single-DOM `xl:table` (`< 1280px` renders stacked cards with unclipped `Arjun Nair (You)` chip and `View` link at `768x1024`, `1024x768`, and `390x844`) + dedicated `NoJobsIllustration` empty state (`14-tech-my-jobs-empty__1440x900.png`) |
| `/technicians` & `/alerts` & Concealment | Plain monochrome lists without role context or empty graphics | Initialized avatar badges, status badges, severity-tinted late alert cards with overdue badges and schedule version tags, clean `"Job Unavailable"` concealment card |

---

## 2. Defects Caught & Fixed During QA

1. **Responsive Table Clipping at `768x1024` and `1024x768`:** Initial redesign switched tables at `md:` (`MyJobsClient`) and `lg:` (`JobsListClient`), causing `Technicians`/`Actions` and `Assigned Crew`/`View` to clip inside containers alongside the `240px` sidebar (`1024px`) or `768px` tablet width. Adjusted both single-DOM tables to `xl:` (`1280px+`) with `lg:grid-cols-3` filter rows and `sm:grid-cols-3 xl:grid-cols-5` lifecycle steps; verified visually across `768x1024`, `1024x768`, `1280x800`, and `1440x900`.
2. **Archive/Restore BFF HTTP Method Mismatch (`405`):** E2E verification (`session6-ui-redesign.spec.ts`) caught that `JobsListClient.tsx` and `JobDetailActions.tsx` sent `PATCH` to `/api/jobs/[id]/archive` and `/api/jobs/[id]/restore` whereas both BFF Route Handlers only accept `POST`. Corrected both components to `POST` and verified all remaining `fetch()` callers match their BFF routes (`GET`/`POST`/`PATCH`/`DELETE`).
3. **Mount Search Debounce Pagination Reset Race:** `JobsListClient.tsx` previously scheduled the 300ms search debounce timer even on initial mount when `searchInput.trim() === debouncedQuery === ''`, which could fire `setPage(1)` right after a user/test filtered and clicked `Next` to reach Page 2 within 300ms. Guarded the effect (`if (trimmed === debouncedQuery) return;`) to eliminate spurious page resets.
4. **Cross-Session Toast Leakage:** Dismissing a Sonner notification right before signing out could keep a dispatcher toast visible immediately after another account logged in on the same browser tab. Added `toast.dismiss()` to `AppShell.tsx` sign-out and `LoginForm.tsx` submit handlers.

---

## 3. Edge Cases, Keyboard & Accessibility Checks

- **Zero backend / schema drift:** Verified via `git diff --exit-code main -- apps/api/src apps/api/prisma/schema.prisma` (exit `0`).
- **Keyboard & Focus Management:**
  - Skip link (`Skip to main content`) targets `#main-content`.
  - Radix UI primitives (`Dialog`, `DropdownMenu`) provide focus trapping, `Escape` key dismissal, and ARIA roles across mobile drawer, Assignment Modal, Bulk Confirmation Dialog, and Archive/Restore Confirmation Dialog (`ConfirmActionDialog`).
  - Verified custom date, search, select, button, and dashboard trend bar focus states use visible focus indicators (`focus-visible:outline-2` / `focus-visible:ring-2`), avoiding blanket `transition-all` or disabled viewport zoom.
- **Reduced Motion:** `MotionConfig reducedMotion="user"` wraps the root app (`Providers.tsx`), and Playwright E2E verifies routes render cleanly under `prefers-reduced-motion: reduce`.
- **Edge States Verified:** Long hospital names and addresses (`wrap`/`truncate`), 0 assigned jobs (`Vikram Patel` empty illustration), search with 0 results (`Clear all filters`), invalid login credentials inline alert, `409 Conflict` assignment rejection modal with `Refresh job`, and non-assigned technician `Job Unavailable` concealment screen.

---

## 4. Verification Run Results (Post-Final Edit)

All commands executed locally against Docker PostgreSQL 17 (`localhost:5433/field_service_dispatch_test`) after the final UI code edit:

| Check Command | Scope | Result |
|---|---|---|
| `git diff --exit-code main -- apps/api/src apps/api/prisma/schema.prisma` | Backend & schema immutability | **Passed** (`0` diff) |
| `pnpm install --frozen-lockfile` | Workspace dependency lockfile integrity | **Passed** (up to date) |
| `pnpm prisma:validate` | Prisma schema validation | **Passed** |
| `pnpm typecheck` | `apps/api` & `apps/web` TypeScript checks | **Passed** (`0` errors) |
| `pnpm lint` | `apps/api` `tsc --noEmit` & `apps/web` `eslint .` | **Passed** (`0` errors, `0` warnings) |
| `pnpm build` | NestJS build + Next.js production build (`14/14` static pages + dynamic SSR/BFF routes) | **Passed** |
| `pnpm --filter web test:e2e` | All 5 Playwright specs (`session3-browser`, `session4-browser` x2, `session5-browser`, `session6-ui-redesign`) against real `next start` + NestJS API + `_test` Postgres | **5 passed (`1.4m`)** |
| `pnpm test` | Backend unit & integration Jest suites (`apps/api`) | **17 suites passed, 120 tests passed (`90.961s`)** |
| `node .../capture-ui.mjs after` | Automated Chromium capture across 5 viewports (`15` user flows) | **57 captures, 0 overflows, 0 broken images, 0 page errors** |
