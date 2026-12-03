# Baseline Incumbent UI Audit (Pre-Elevation on `ui/complete-redesign`)

Baseline screenshots inspected visually (`1440x900` & `390x844`):
- `01-landing-1440.png`, `02-login-1440.png`, `03-dashboard-1440.png` (and skeleton pass), `04-jobs-1440.png`, `05-job-detail-1440.png`, `06-alerts-1440.png`, `07-technicians-1440.png`, `08-dashboard-390.png`, `09-jobs-390.png`, `10-bulk-dispatch-1440.png`, `11-job-new-1440.png`, `12-tech-dashboard-1440.png`, `13-tech-my-jobs-1440.png`, `14-tech-my-jobs-390.png`.

---

## 1. Visual & Architectural Critique (`impeccable` + `design-taste-frontend`)

### Public & Auth (`Persuade` Zone)
1. **Generic AI hero asset & weak visual proof (`/`)**: `dispatch-ops-hero.jpg` is an isometric cartoon tablet floating inside double-nested white/gray rounded frames. It communicates generic SaaS clipart rather than real conflict-safe dispatch software.
2. **Oversized top/bottom canvas void & headline wrap (`/`)**: Headline wraps awkwardly (`built for conflict-` / `free schedules` breaking a hyphenated word across lines) with excessive empty whitespace around a single card and 3 tiny muted feature blurbs.
3. **Default template font (`Plus Jakarta Sans`)**: Identified across `impeccable/reference/new-work.md` and `design-taste-frontend/references/layout-v4.md` as an over-indexed template default. Replacing with `Epilogue Variable` (display headings) + `Onest Variable` (crisp high-aperture UI sans) + `JetBrains Mono Variable` (refs, timestamps, tabular telemetry) eliminates generic feel.

### Operations App (`Operate` Zone)
4. **Heavy nested double borders (`craft-floor.md` violation)**: `03-dashboard-1440.png` (Status Breakdown rows & Technician Workload cards inside bordered `.fsd-surface` cards) and `05-job-detail-1440.png` (sub-cards inside bordered panels) stack two visible rounded borders (`1px solid #DCE2EA` inside `1px solid #DCE2EA`), adding grid noise instead of hairline rows / tonal surfaces.
5. **Misleading technician loading state (`12-tech-dashboard-1440.png`)**: During initial fetch on `/dashboard` as technician, `TechnicianDashboardClient` renders `[0 active assigned]` in a green badge alongside blank rounded boxes, misleading users into thinking zero jobs are assigned before data arrives.
6. **Above-the-fold pushdown on `/jobs` and `/bulk-dispatch` (`04-jobs-1440.png`, `10-bulk-dispatch-1440.png`)**: A full-width `Daily Dispatch Sheet (CSV)` banner sits above the 2-row filter panel and bulk bar, pushing the actual job table halfway down the desktop screen.
7. **Row button clutter & horizontal squeeze (`/jobs`, `/bulk-dispatch`)**: Every active row shows four separate bordered pill buttons (`View`, `Assign`, `Edit`, `Archive`), competing for attention instead of anchoring primary inspection (`View` / `Assign`) cleanly alongside restrained edit/archive controls.
8. **Sparse horizontal layouts (`/technicians`, `/jobs/new`, `/alerts`)**: `/technicians` leaves large unused horizontal space across 3 columns; `/jobs/new` leaves large empty side margins in `1440px`; `14-Day Completion Trend` renders empty vertical rounded tracks when counts are `0`.
9. **Mobile header action bloat (`14-tech-my-jobs-390.png`)**: `Refresh` stretches 100% width across the mobile viewport between title and job card.
10. **Absent keyboard command workflow**: Operations power users have no `⌘K` / `Ctrl+K` quick jump across jobs, alerts, bulk dispatch, or technician views.

---

## 2. Heuristic & Cognitive Load Scorecard (`impeccable`)

| Area | Score (1-5) | Evidence & Needed Fix |
| --- | --- | --- |
| Visibility of System Status | 3 | Technician `/dashboard` flashes green `0 active assigned` before load completes; improve loading skeletons & status feedback. |
| Match System <-> Real World | 4 | Clear status names (`Unassigned`, `Assigned`, `En Route`, `On Site`, `Completed`) and timezone disclosures; lifecycle needs connected visual track. |
| User Control & Freedom | 4 | Modal escape & cancel work; add collapsible/compact filter controls + quick `⌘K` navigation + URL query persistence option. |
| Consistency & Standards | 2.5 | `ui/` contains only 5 raw wrappers with 10 bespoke button variants (`dark`, `dangerOutline`, `infoOutline`); zero `shadcn/ui` primitives (`Tooltip`, `Tabs`, `Command`, `AlertDialog`, `Table`, `Badge`). |
| Error Prevention | 3 | Frontend form caps (`JobForm.tsx:246` 120 chars, `:288` 255 chars, `:308` 2000 chars, `:370` min 15; `JobPartsPanel.tsx:291` 120; `JobLifecyclePanel.tsx:328` 2000) diverge from DTO schema bounds (`200`, `500`, `4000`, `min 1`). |
| Recognition Rather Than Recall | 3.5 | Header lacks context breadcrumb/command shortcut cue; bulk eligibility rules can be clearer inline. |
| Flexibility & Efficiency | 2.5 | Dispatchers duplicate sidebar nav links inside dashboard header; no keyboard palette (`⌘K`). |
| Aesthetic & Minimalist Design | 2.5 | Double-bordered cards, boxy 14-day histogram tracks, AI clipart hero, repeated CSV banners across pages. |

---

## 3. Interaction & Motion Critique Table (`emil-design-eng`)

| Before | After | Why |
| --- | --- | --- |
| `Button.tsx:6` uses `transition-colors` on 10 ad-hoc variants without explicit Tailwind `focus-visible` ring tokens, relying solely on global `outline`. | Standardized shadcn `Button` (`cva` semantic variants) with unified subtle press feedback (`scale(0.97)` on fine-pointer hover/active via `globals.css`) and explicit focus rings. | Keeps button feedback crisp under 180ms without bouncy overshoot or ambiguous color variants. |
| `AppShell.tsx:376` (`DropdownMenu.Content`) pops instantaneously with zero `transform-origin` awareness and sharp abrupt unmount. | Origin-aware subtle entrance (`transform-origin: var(--radix-dropdown-menu-content-transform-origin)`, `scale(0.96 -> 1)`, `opacity`, `150ms`, custom `--ease-out`) + keyboard-safe dismissal. | Popovers must originate from their trigger cleanly and stay brisk (`<=180ms`). |
| No `TooltipProvider` or unified delay rules; compact icon/action buttons rely on browser native titles or lack hints. | Global `<TooltipProvider delayDuration={350} skipDelayDuration={250}>` with quick origin-aware shadcn `Tooltip`. | Prevents jarring delay when scanning adjacent toolbar buttons (`skipDelayDuration`). |
| `ModalDialog.tsx:47` & mobile drawer appear without directional entrance/easing tuned for drawer vs dialog. | Crisp shadcn `Dialog`, `AlertDialog`, and `Sheet` primitives using `cubic-bezier(0.32, 0.72, 0, 1)` for slide drawers and subtle `scale(0.97 -> 1)` (`>= 0.95`, never `0`) for dialogs. | Follows Emil's `>= 0.95` scale rule and drawer deceleration curve. |
| Zero `MotionConfig reducedMotion="user"` wrapper around Motion primitives; `globals.css` skips Motion component props. | Wrap root app in `<MotionConfig reducedMotion="user">` and guard custom counters (`SlidingNumber`/`NumberTicker`) with `useReducedMotion()`. | Guarantees full reduced-motion compliance across both CSS and Motion animations. |
| Future `⌘K` Command Palette needs instant response. | `CommandDialog` opens/closes instantly (`duration-0`) when triggered by `⌘K`/`Ctrl+K`. | Frequently invoked keyboard shortcuts feel laggy if animated (`emil-design-eng`). |

---

## 4. `web-design-guidelines` Terse `file:line` Baseline Findings

- `apps\web\src\app\layout.tsx:6-20`: Uses template default `Plus Jakarta Sans` variable font rather than distinctive non-generic display/UI typography.
- `apps\web\src\components\AppShell.tsx:105-111`: `userInitials` splits on `/\s+/` and indexes UTF-16 code units (`parts[0][0]`), breaking multi-byte emoji/CJK graphemes; same issue in `technicians\page.tsx:12-16`.
- `apps\web\src\components\ui\Input.tsx:9`, `Select.tsx:15`: `focus:outline-none` relies purely on single-border shift and global outline override rather than explicit `focus-visible:ring-2` styling in the component class.
- `apps\web\src\components\JobForm.tsx:135,246,288,308,370`: Client bounds (`120`/`255`/`2000` max, `15` min) conflict with backend DTO (`200`/`500`/`4000` max, `1` min).
- `apps\web\src\components\JobPartsPanel.tsx:291`: `maxLength={120}` disagrees with `CreatePartUsageDto` `@MaxLength(200)`.
- `apps\web\src\components\JobLifecyclePanel.tsx:328`: `maxLength={2000}` disagrees with `TransitionJobStatusDto` `@MaxLength(4000)`.
- `apps\web\src\components\TechnicianDashboardClient.tsx:103-105` & header pill: Renders optimistic `0 active assigned` count while `isLoading === true`.
- `apps\web\src\components\DispatcherDashboardClient.tsx:652`, `JobDetailClient.tsx:245`, `JobsListClient.tsx:1192`: Micro-badges use sub-11px (`text-[10px]`) uppercase tracking.
- `apps\web\src\app\page.tsx:117`: Embeds AI isometric clipart `dispatch-ops-hero.jpg` in double-bordered frame rather than a crisp, domain-authentic operational schematic + interactive UI preview.
- `apps\web\src\components\JobsListClient.tsx:1199,1205`: Uses `.xl:truncate` without tooltip/full-title disclosure affordance (`title`) for long customer/site strings.

---

## 5. `frontend-design` Pass 1 -> Pass 2 Design Plan

- **Pass 1 Aesthetic Direction:** *Precision Operations Control* — deep maritime-slate command rail (`#0C1524`), cool hairline architectural paper canvas (`#F4F6F9`), crisp `#FFFFFF` primary sheets (`1px solid #DCE2EA`, subtle tonal inner bands instead of stacked borders), restrained cobalt primary action (`#1D4ED8`), operational teal (`#0F766E`) for active dispatch states, and high-signal amber/crimson strictly for priority/late/conflict alerts. Typography: `Epilogue Variable` display headings, `Onest Variable` legible geometric UI copy, `JetBrains Mono Variable` IDs/timestamps/tabular counters.
- **Pass 2 Self-Critique & Refinement:**
  - Removed repeated CSV banners on top of work-order lists (consolidate CSV export cleanly inside utility bar / header popover / structured footer strip without breaking label contracts).
  - Converted `/` from an AI tablet illustration + 3 blurbs into an architectural **Split Live Operations Hero**: genuine interactive schedule-slot conflict/lifecycle simulator (`app-frame` using `magicui/animated-beam` & `dot-pattern` adapted cleanly) + custom SVG operational architecture asset (`public/images/dispatch-system-map.svg` rendered via `<img>` with explicit width/height and crisp technical detailing) + clean 3-step operational flow + system guarantees.
  - Upgraded `/jobs` and `/bulk-dispatch` filter bar into a crisp structured strip with active filter chips and single-DOM accessible `<table>` rows.
