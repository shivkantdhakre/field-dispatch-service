# Field Service Dispatch — Design System & UI Architecture (`docs/DESIGN.md`)

**Branch:** `ui/complete-redesign`  
**Framework Target:** Next.js 15 App Router (`react@19`), Tailwind CSS v4 (`@tailwindcss/postcss`), `next/font/local` (`@fontsource-variable/*`), Lucide icons, Radix Dialog primitives, Motion (`motion/react`).

---

## 1. Visual Direction & Surface Modes

Field Service Dispatch operates across two calibrated visual registers anchored by one cohesive palette and typographic voice:

1. **Public Entry & Authentication (`/`, `/login`) — Editorial Clarity Mode:**
   - Purpose: Orient dispatchers and field technicians in under 5 seconds with domain specificity, zero generic SaaS marketing clichés, and trustworthy login ergonomics.
   - Composition: High-contrast daylight slate canvas (`#F4F6F9`), crisp hairlines (`#DCE2EA`), directional typographic hierarchy, a custom operational vector diagram illustrating conflict-free dispatch-to-field handoffs, and clear action paths.
   - Strict avoidances: No purple/lavender gradients, no `ALL-CAPS` kicker eyebrows above headings, no invented marketing metrics or fake testimonials, and zero embedded static demo passwords in the login form.

2. **Authenticated Workspace (`/dashboard`, `/jobs`, `/jobs/[id]`, `/bulk-dispatch`, `/alerts`, `/technicians`, `/my-jobs`) — Operational Precision Mode:**
   - Purpose: High-clarity task execution for office dispatchers planning schedules and mobile technicians updating live field visits.
   - Structural hierarchy:
     - **Chrome Anchor:** Deep Asphalt Slate (`#0E1726`) collapsible/responsive sidebar + subtle frosted utility topbar (`#F7F8FA/90`).
     - **Canvas:** Calm cool daylight neutral (`#F4F6F9`) keeping eye fatigue low over multi-hour shifts.
     - **Containers:** Crisp elevated white cards (`#FFFFFF`) bounded once by hairline `1px` borders (`#DCE2EA`)—never nested double-boxed borders, never decorative blur/glass cards, and never one-sided left accent stripes (`border-l-4`). Modals, slide-over drawers, and dropdown menus declare elevation through calibrated layered offset shadows (`shadow-overlay`).

---

## 2. Color Palette & Semantic Tokens

Defined in `apps/web/src/app/globals.css` using Tailwind CSS v4 `@theme` and semantic CSS custom properties:

| Token | Hex Value | Semantic Role & Contrast Guidance |
|---|---|---|
| `--bg-canvas` | `#F4F6F9` | Primary workspace & page background |
| `--bg-surface` | `#FFFFFF` | Primary elevated panel, table, form & modal surface |
| `--bg-surface-muted` | `#F8FAFC` | Subtle table headers, inactive step tracks, read-only panels |
| `--bg-rail` | `#0E1726` | Desktop navigation rail & mobile drawer surface (`#F8FAFC` text >= 14:1 contrast) |
| `--bg-rail-active` | `#1A2942` | Active sidebar navigation surface paired with `#38BDF8` accent indicator |
| `--ink-primary` | `#0F172A` | Primary headings, customer names, high-contrast body text |
| `--ink-secondary` | `#475569` | Secondary labels, addresses, timestamps (>= 7:1 contrast on white) |
| `--ink-muted` | `#64748B` | Supporting captions, placeholder text (>= 4.5:1 AA on white/surface-muted) |
| `--border-hairline` | `#DCE2EA` | Standard panel, input, and divider stroke |
| `--border-strong` | `#B8C4D4` | Interactive hover boundaries and emphasized form dividers |
| `--accent-primary` | `#1D4ED8` | Primary dispatch action CTAs, active tabs, keyboard `:focus-visible` ring (`#FFFFFF` text) |
| `--accent-primary-hover` | `#1E40AF` | Primary button hover surface |
| `--accent-signal` | `#D97706` | Active operational attention (`EN_ROUTE`, `HIGH` priority, highlight workload) |
| `--status-unassigned-*` | `#475569` on `#F1F5F9` (`#CBD5E1`) | Unassigned queue state (`CircleDashed` icon) |
| `--status-assigned-*` | `#1D4ED8` on `#EFF6FF` (`#BFDBFE`) | Scheduled technician assigned (`UserCheck` icon) |
| `--status-en-route-*` | `#B45309` on `#FFFBEB` (`#FDE68A`) | Technician traveling to site (`Truck` icon) |
| `--status-on-site-*` | `#0F766E` on `#F0FDFA` (`#99F6E4`) | Work active on site (`Wrench` icon) |
| `--status-completed-*` | `#15803D` on `#F0FDF4` (`#BBF7D0`) | Job completed cleanly (`CheckCircle2` icon) |
| `--danger-*` | `#B91C1C` on `#FEF2F2` (`#FECACA`) | Late alerts, `URGENT` priority, schedule conflicts (`409`), destructive confirmation |

> **Accessibility Rule:** Color never acts as the sole signal. Every priority (`LOW`, `NORMAL`, `HIGH`, `URGENT`), job lifecycle status (`UNASSIGNED`..`COMPLETED`), late-alert badge, and KPI indicator combines crisp semantic SVG iconography + explicit accessible text + tabular numerals (`tabular-nums`).

---

## 3. Typography & Type Scale

Self-hosted via `next/font/local` using `@fontsource-variable/*` WOFF2 files in `apps/web/src/app/layout.tsx` (zero external runtime requests, zero FOUT/CLS):

- **Primary Sans (`--font-sans`):** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`, `800`)
  - Clean geometric letterforms optimized for dense dashboard legibility and mobile touch screens.
- **Technical Monospace (`--font-mono`):** `JetBrains Mono` (`400`, `500`, `600`)
  - Applied **strictly** to telemetry & identifiers: short job refs (`#C3DAF072`), part quantities (`2.50`), schedule versions (`v1`, `v2`), timeline sequences (`#5`), and aligned KPI counts/timestamps via `font-variant-numeric: tabular-nums`.

| Element | Size / Line-Height | Weight | Tracking | Notes |
|---|---|---|---|---|
| Landing Display `h1` | `2.25rem–3rem` / `1.12` | `800` | `-0.03em` | `text-wrap: balance`; max ~70ch |
| Workspace Page `h1` | `1.5rem–1.75rem` / `1.25` | `700` | `-0.02em` | Fixed `rem` scale for steady DPI scanability |
| Section Heading `h2` | `1.0625rem` / `1.35` | `700` | `-0.015em` | Clear spacing buffer above (`>=20px`) vs below (`8–12px`) |
| Card / Table Primary | `0.875rem` (`14px`) / `1.45` | `600` / `400` | Normal | Standard table cell & card copy |
| Supporting Metadata | `0.75rem` (`12px`) / `1.4` | `500` / `400` | Normal | Minimum comfortable operational metadata size |
| KPI Figure | `1.875rem–2.25rem` / `1.1` | `700` | `-0.03em` | `tabular-nums` prevents width jitter |

---

## 4. Responsive Breakpoints & Structural Rules

Verified target viewports: **`1440x900`**, **`1280x800`**, **`1024x768`**, **`768x1024`**, and **`390x844`** (zero unwanted `documentElement` horizontal overflow at every width).

1. **Shell (`AppShell`):**
   - `>= lg` (`1024px+`): Persistent `240px` dark navigation rail (`flex-shrink-0`) + flexible main canvas (`min-w-0 flex-1`).
   - `< lg` (`768px`, `390px`): Sticky top header (`h-14`) with accessible slide-over navigation drawer (`Escape` close, focus management, `overscroll-behavior: contain`, click-outside backdrop).
2. **Tables vs Mobile Task Cards (`/jobs`, `/bulk-dispatch`, `/my-jobs`, `Parts Used`):**
   - **`>= md` (`768px+` & `1024px+` / `1440px`):** Semantic HTML `<table>` fits **every column including `Actions` comfortably on desktop `1280px+` and `1440px`** without horizontal clipping by combining tight cell rhythm, compact 2-line `Scheduled + Duration` cells, bounded customer/site truncation (`min-w-0` + `title`), and clean compact row buttons (`View`, `Assign`, `Edit`, `Archive`/`Restore`).
   - **`< md` (`390x844` mobile):** Dedicated mobile card layout (`md:hidden`, paired with `hidden md:block` desktop table so accessible DOM and Playwright desktop `<tr>` queries stay 100% unambiguous) displays full customer, site address, scheduled window, priority/status badges, assigned technicians, selection checkbox, and full touch-friendly action buttons (`>= 40px` hit target) with **zero horizontal panning**.
3. **Dashboard Charts & KPI Grid:**
   - KPI strip prioritizes active queue health and late escalation clearly (`grid-cols-2 md:grid-cols-3 xl:grid-cols-5`, zero awkward wrapping button rows).
   - 14-day Completion Trend renders `grid-cols-7 md:grid-cols-14` so **all 14 daily buckets remain simultaneously visible without clipping even at `390px` mobile**, enriched with interactive hover/keyboard focus inspection showing exact date & completions without relying on hover alone.
4. **Job Detail Layout (`/jobs/[id]`):**
   - Stepper sits full-width across the top (`Job Lifecycle`) showing current step and forward-only CTA (`Start Travel`, `Mark On Site`, `Complete Job`).
   - Below stepper on `>= xl`: balanced 2-column split (`7/12` primary work details, parts table/composer, notes thread + composer; `5/12` metadata/assignments card + vertical-spine immutable audit timeline).

---

## 5. Micro-Interactions, Motion & Browser Surface Craft

- **Curves (`globals.css`):**
  - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for responsive UI arrivals, drawers, dialogs, and toast notifications (`150–240ms`, exits slightly faster `120–160ms`).
  - Press feedback: Subtle `active:scale-[0.98]` on interactive buttons inside `@media (hover: hover)` / pointer contexts; zero animations on keyboard-heavy repetitive filter inputs or table pagination.
  - **Reduced Motion (`prefers-reduced-motion: reduce`):** Wrapped in `<MotionConfig reducedMotion="user">` plus CSS `@media (prefers-reduced-motion: reduce)` removing translational travel while preserving subtle opacity/color state transitions.
- **Native Surface Polish (`globals.css`):** Custom `::selection` highlight matching primary cobalt tint, crisp `focus-visible` 2px offset outline tokens (`#1D4ED8`), tuned scrollbar styling on light/dark containers, and explicit `color-scheme: light` for reliable Windows/Chrome native `<select>` and date inputs.

---

## 6. Copy & Error Recovery Standards

- **Domain-plain terminology:** Replace internal code tokens in subtitles and banners (e.g., `"Past scheduled completion time without active dismissal for this schedule"` instead of `"derived scheduledStartAt + estimatedDurationMinutes"`).
- **Grammar & Pluralization:** Dedicated singular/plural handling across counts (`1 running-late job requires…`, `1 active job` vs `2 active jobs`).
- **Action-oriented Errors & Empty States:** Every validation summary, `409` concurrency/schedule conflict, and empty search/queue state uses custom geometric SVG graphics where helpful, keeps user input intact, and offers concrete recovery (`Clear all filters`, `Refresh job`, link to conflicting job).
- **Safe Destructive/State Confirmation:** Inline `Archive` / `Restore` actions in table rows and job detail headers route through an accessible confirmation dialog explaining impact cleanly while preserving instant feedback.
