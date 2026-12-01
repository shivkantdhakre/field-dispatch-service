# UI Library & Component Stack Decisions (`docs/ui-library-decisions.md`)

**Branch:** `ui/complete-redesign`  
**Target Workspace:** `apps/web` (`Next.js 15.5.29`, `React 19.3.1`, `TypeScript ~5.9.3`, `Tailwind CSS 4.3.5`)

---

## 1. Selected Libraries & Verified Provenance

All runtime packages installed directly in `apps/web/package.json` via `pnpm --filter web add`:

| Package | Resolved Version | License | Purpose in Redesign | Why Chosen Over Alternatives |
|---|---|---|---|---|
| `lucide-react` | `1.85.0` | `ISC` | Consistent geometric 1.75px stroke iconography across navigation rail, status/priority badges, filters, empty states, alerts, and actions | Lightweight ESM tree-shaking, React 19 peer clean, unified stroke geometry vs mixing ad-hoc SVGs or emoji |
| `motion` | `14.14.0` | `MIT` | Restrained transitions via `MotionConfig reducedMotion="user"`, `AnimatePresence`, mobile drawer, inline conflict/status alerts, and subtle public entry transition | React 19 compatible, hardware-accelerated shorthand transforms in `>=14.2`, built-in OS reduced-motion propagation |
| `@radix-ui/react-dialog` | `1.3.1` | `MIT` | Accessible modal primitives (`AssignmentModal`, bulk-assign confirmation dialog, archive confirmation modal, mobile drawer portal/focus management) | Battle-tested ARIA `role="dialog"`, focus trapping, `Escape` handling, and scroll lock without heavyweight UI suites |
| `@radix-ui/react-dropdown-menu` | `2.2.1` | `MIT` | Accessible topbar user account menu with keyboard arrow navigation, `Escape` dismissal, and `role="menuitem"` semantics | Replaces hand-rolled `mousedown`/`document` listeners while preserving existing menu ARIA contracts |
| `sonner` | `2.0.8` | `MIT` | Non-blocking toast notifications complementing inline `role="alert"` banners for confirmation feedback (CSV exported, part recorded, archive toggled) | Minimal DOM overhead, accessible `aria-live`, smooth interruptible stacking matching `emil-design-eng` guidance |
| `class-variance-authority` | `0.7.1` | `Apache-2.0` | Composable variant definitions (`Button`, `Badge`) in `apps/web/src/components/ui/*` | Standard clean variant typing without runtime style objects |
| `clsx` + `tailwind-merge` | `2.1.1` / `3.7.2` | `MIT` | `cn()` utility (`apps/web/src/lib/utils.ts`) resolving conditional and overridden Tailwind v4 utility classes safely | Zero-config class deduplication for reusable component primitives |
| `@fontsource-variable/plus-jakarta-sans` & `@fontsource-variable/jetbrains-mono` | `5.3.0` | `OFL-1.1` | Self-hosted variable WOFF2 assets bundled cleanly via `next/font/local` | Deterministic offline/CI Next.js 15 font preloading with zero external Google CDN dependency during build or runtime |

---

## 2. Explicit Technical & Compatibility Decisions

1. **Native `<select>` retained over Radix Custom Select for Queue/Assignment selectors:**
   - Playwright E2E regression tests (`session3-browser.spec.ts`, `session5-browser.spec.ts`) and mobile/keyboard native pickers rely on real `<select>`/`<option>` DOM semantics (`selectOption()`, `locator('option')`, platform mobile wheel pickers, instant typeahead). Rather than breaking native form semantics, selects are styled consistently in `apps/web/src/components/ui/Select.tsx` using a uniform `h-10` surface, custom Lucide `ChevronDown` icon indicator, high-contrast option surfaces (`color-scheme: light`), and crisp `:focus-visible` ring styling.
2. **Domain-crafted React/Tailwind SVG & Flexbox Visualizations over Heavy Charting Packages:**
   - The application renders a single 14-day completed-jobs histogram (`DispatcherDashboardClient`) plus proportional workload and status bars. Handcrafting an accessible interactive 14-day chart (`grid-cols-7 md:grid-cols-14`) with keyboard-focusable bar buttons, visible value readouts, tabular figures, and exact `data-testid="completion-day-bucket"` / `data-date` / `data-count` attributes avoids shipping ~150 KB+ of heavy charting dependencies (`recharts`/`d3` SSR hydration edge cases in React 19) while delivering stronger responsiveness on `390x844` mobile.
3. **Typography Self-Hosted via `@fontsource-variable/*` + `next/font/local`:**
   - `Plus Jakarta Sans` and `JetBrains Mono` variable WOFF2 assets from `@fontsource-variable/*` are bundled cleanly through `next/font/local` (`apps/web/src/app/layout.tsx`), giving automatic preloading, fallback metrics, zero CLS, and zero external network dependency during CI/cloud builds.
4. **Pure Styling & Presentation Boundary (`apps/api` & BFF Untouched):**
   - Zero backend API dependencies or client data libraries (`react-query`, `axios`) were introduced; all `fetch('/api/*')` request cancellation (`AbortController`), optimistic-lock `expectedUpdatedAt`, and `HttpOnly` cookie semantics remain cleanly intact.
