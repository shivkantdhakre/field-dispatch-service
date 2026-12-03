---
name: Field Service Dispatch
description: Daylight cobalt, sky-blue, butter-yellow, cream, and midnight-navy design system unifying landing and operations views.
colors:
  cobalt-primary: "#1D4ED8"
  cobalt-hover: "#1740B8"
  sky-mist: "#E0F2FE"
  sky-border: "#BAE6FD"
  butter-glow: "#FDE047"
  butter-soft: "#FEF9C3"
  butter-tint: "#FFFBEB"
  butter-ink: "#854D0E"
  cream-canvas: "#FAF8F2"
  pure-surface: "#FFFFFF"
  ice-surface: "#F5F8FD"
  midnight-ink: "#0B1D3A"
  slate-body: "#475569"
  muted-meta: "#64748B"
  hairline-ice: "#DCE6F5"
  hairline-strong: "#B6C8E2"
  emerald-ok: "#15803D"
  crimson-alert: "#B91C1C"
typography:
  hero:
    fontFamily: "Oswald Variable, Barlow Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "5.8rem"
    fontWeight: 600
    lineHeight: 0.94
  hero-mobile:
    fontFamily: "Oswald Variable, Barlow Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.85rem"
    fontWeight: 600
    lineHeight: 0.94
  hero-compact:
    fontFamily: "Oswald Variable, Barlow Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.3rem"
    fontWeight: 600
    lineHeight: 0.94
  hero-compact-max:
    fontFamily: "Oswald Variable, Barlow Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.6rem"
    fontWeight: 600
    lineHeight: 0.94
  hero-laptop:
    fontFamily: "Oswald Variable, Barlow Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "4.85rem"
    fontWeight: 600
    lineHeight: 0.94
  display:
    fontFamily: "Barlow Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 0.96
  headline:
    fontFamily: "Barlow Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.08
  title:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.35
  body:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
  hero-subtitle:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  hero-subtitle-compact:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.38
  label:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
  micro:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
  pill: "9999px"
spacing:
  xs: "0.5rem"
  sm: "0.75rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2.5rem"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-primary}"
    textColor: "{colors.pure-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1rem"
    height: "2.375rem"
  button-butter:
    backgroundColor: "{colors.butter-glow}"
    textColor: "{colors.midnight-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1.25rem"
  card-surface:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.midnight-ink}"
    rounded: "{rounded.lg}"
    padding: "1.25rem"
  input-field:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.midnight-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "2.375rem"
  badge-butter:
    backgroundColor: "{colors.butter-soft}"
    textColor: "{colors.butter-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
---

# Design System: Field Service Dispatch

## Overview

**Creative North Star: "Daylight Dispatch Clarity"**

Royal cobalt commits sit over warm cream canvases (`#FAF8F2`), white cards (`#FFFFFF`), and sky-blue accents (`#E0F2FE`); butter yellow (`#FEF9C3`) strictly flags queues and spotlights.

**Key Characteristics:**
- Single-border white cards (`1px solid`) over warm cream workspace.
- Condensed display headings with geometric sans copy and tabular mono IDs.

## Colors

### Primary
- **Royal Cobalt & Hover** (`{colors.cobalt-primary}`, `{colors.cobalt-hover}`): Primary CTAs, active nav bars, progress fills, focus rings.

### Secondary
- **Sky Mist & Butter Highlight** (`{colors.sky-mist}`, `{colors.sky-border}`, `{colors.butter-glow}`, `{colors.butter-soft}`, `{colors.butter-tint}`, `{colors.butter-ink}`): Role chips, gauge tracks, portrait halos, capability strip, load callouts.

### Neutral
- **Surfaces, Ink & Feedback** (`{colors.cream-canvas}`, `{colors.pure-surface}`, `{colors.ice-surface}`, `{colors.midnight-ink}`, `{colors.slate-body}`, `{colors.muted-meta}`, `{colors.hairline-ice}`, `{colors.hairline-strong}`, `{colors.emerald-ok}`, `{colors.crimson-alert}`): Base surfaces, headings, hairlines, completions, `409` alerts.

**The Accent Discipline Rule.** Yellow never replaces cobalt on commit CTAs; gradients appear only on `.fsd-hero-sky` and `.fsd-panel-cobalt`.

## Typography

**Hero Display Font:** `Oswald Variable` (local 200–700, hero weight 600)
**Display Font:** `Barlow Condensed` (local 600, 700, 800)
**Body Font:** `Onest Variable` (local 100–900)
**Label/Mono Font:** `JetBrains Mono Variable` (local 100–800)

- **Hero:** `600`, `clamp(2.3rem–5.8rem)` for landing hero headline (`Oswald Variable`).
- **Display:** `800`, `2.25rem`–`3rem` for section and dashboard titles.
- **Headline & Title:** `700`–`800`, `1.125rem`–`1.875rem` for headers and modals.
- **Body & Mono:** `400`–`600`, `11px`–`0.875rem` (`55–75ch`) for forms, notes, and `.tabular-nums` IDs.

**The Tabular Integrity Rule.** Numeric KPIs, timestamps, shares, and charts enforce `font-variant-numeric: tabular-nums`.

## Layout

Marketing flows inside `max-w-6xl` with curved overlaps and scalloped butter strips. Console views pair a `240px` fixed white rail (`lg+`) and `60px` header with `max-w-[1360px]` grids: 5 KPI columns, 4:8 Dispatch Board (`Unassigned Jobs` + hourly `Technician Schedule`), 6:6 overview cards, and `390px` mobile cards (`0px` overflow).

## Elevation & Depth

Surfaces rely on `1px solid` borders (`hairline-ice`) and subtle surface shifts (`cream-canvas` -> `ice-surface` -> `pure-surface`). Shadows are withheld from list items and appear only on `shadow-xs` boards and `.shadow-popover`/`.shadow-overlay` modals.

**The Single-Border Rule.** Never nest bordered cards inside bordered containers when `divide-y` hairlines convey grouping.

## Shapes

Rounded corners span `8px` (`sm`) badges, `12px` (`md`) inputs/buttons, `16px` (`lg`) cards, `24px` (`xl`) modals, and `9999px` (`pill`) chips/avatars.

## Components

- **Buttons:** `12px` radius (`8px` compact), `cobalt-primary` -> `cobalt-hover` (`160ms` `cubic-bezier(0.23, 1, 0.32, 1)`), fine-pointer `scale(0.97)`, `2px` focus rings; `butter` and white `hero`/`outline` secondary variants.
- **Chips, Cards & Inputs:** Full pill tags; `1px` `hairline-ice` white cards (`20px` padding); `38px` inputs with cobalt focus halo and `role="alert"` errors.
- **AppShell & Dispatch Board:** Fixed `240px` rail, `Avatar` dropdown, `⌘K` palette, `alerts-nav-badge`, `Unassigned Jobs` queue + hourly `Technician Schedule`, and reduced-motion `RadialGauge` rings.

## Do's and Don'ts

### Do:
- **Do** preserve role isolation—never render emails in `Technician Workload` or leak dispatcher metrics to technician routes.
- **Do** use explicit CSS transitions, gate `scale(0.97)` on `@media (hover: hover) and (pointer: fine)`, apply `overflow-wrap: anywhere`, and pair `AvatarImage` with `AvatarFallback`.

### Don't:
- **Don't** invent fake maps, reviews, payments, or mock data, nor use purple gradients, green themes, nested borders, or uppercase kickers.
