# Visual & Brand Assets (`docs/ui-assets.md`)

**Branch:** `ui/complete-redesign`

---

## 1. Bespoke Brand Identity & App Icon

| Asset | File Path | Format & Dimensions | Usage & Accessibility |
|---|---|---|---|
| Dispatch Relay App Icon / Favicon | [`apps/web/src/app/icon.svg`](../apps/web/src/app/icon.svg) | SVG (`64×64` viewBox) | Next.js App Router native icon (`#0E1726` container with dual routed cobalt `#38BDF8` & amber `#F59E0B` waypoint paths) |
| Reusable Brand Mark Component | [`apps/web/src/components/BrandMark.tsx`](../apps/web/src/components/BrandMark.tsx) | Inline React SVG (`sm`/`md`/`lg`) | Used in public entry `/`, login `/login`, and dark sidebar header (`aria-hidden="true"` beside live brand label) |

---

## 2. Generated Architectural Editorial Hero Asset

| Asset | File Path | Dimensions & Weight | Usage & Optimization |
|---|---|---|---|
| Field Operations Hero Artwork | [`apps/web/public/images/dispatch-ops-hero.jpg`](../apps/web/public/images/dispatch-ops-hero.jpg) | `1376 × 768` JPEG (`462,709 bytes`) | Generated via `image-generator` subagent strictly aligned to our palette (`#F4F6F9`, `#0E1726`, `#1D4ED8`, `#0F766E`, `#D97706`) with zero embedded gibberish text; visually inspected prior to integration and rendered via Next.js `<Image>` (automatic WebP/AVIF negotiation, explicit dimensions, zero layout shift, descriptive `alt` text on `/`) |

---

## 3. Custom Geometric Empty & Error State Illustrations

Authored cleanly inside [`apps/web/src/components/illustrations/DispatchVisuals.tsx`](../apps/web/src/components/illustrations/DispatchVisuals.tsx) (`aria-hidden="true"` alongside explicit semantic headings & recovery actions):

| Component | Surface Coverage | Palette / Motif |
|---|---|---|
| `NoJobsIllustration` | `/jobs`, `/bulk-dispatch`, `/my-jobs` empty queue / zero search results | Dashed slot placeholder + cobalt `+` action indicator |
| `NoAlertsIllustration` | `/alerts` zero active late jobs | Emerald `#F0FDF4` card + verified checkmark seal |
| `NoPartsIllustration` | `JobPartsPanel` when zero parts recorded yet | Geometric service wrench + part ledger lines |
| `NoTimelineIllustration` | `JobTimelinePanel` when timeline/events empty or loading fallback | Deterministic sequence spine nodes (`#1D4ED8` -> `#94A3B8`) |
| `UnavailableStateIllustration` | `/jobs/[id]` (`Job Unavailable` / `404` concealment), `not-found.tsx`, `error.tsx`, `/jobs/[id]/edit` archived block | High-contrast alert ring inside `#FEF2F2` perimeter card |
