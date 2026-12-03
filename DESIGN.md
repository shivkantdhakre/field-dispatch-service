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

<!-- impeccable:design-map -->
Name: Field Service Dispatch
Colors: primary: cobalt-primary #1D4ED8; secondary: sky-mist #E0F2FE; tertiary: butter-glow #FDE047; neutral: cream-canvas #FAF8F2; primary: cobalt-hover #1740B8; neutral: midnight-ink #0B1D3A
Fonts: Oswald Variable (hero); Barlow Condensed (display, headline); Onest Variable (title, body, hero-subtitle); JetBrains Mono Variable (label, micro)
Spacing: xs 0.5rem, sm 0.75rem, md 1rem, lg 1.5rem, xl 2.5rem
Radius: sm 0.5rem, md 0.75rem, lg 1rem, xl 1.5rem, pill 9999px
North Star: "Daylight Dispatch Clarity"
Rules:
- The Accent Discipline Rule. Yellow never replaces cobalt on commit CTAs; gradients appear only on `.fsd-hero-sky` and `.fsd-panel-cobalt`.
- The Tabular Integrity Rule. Numeric KPIs, timestamps, shares, and charts enforce `font-variant-numeric: tabular-nums`.
- The Single-Border Rule. Never nest bordered cards inside bordered containers when `divide-y` hairlines convey grouping.
Don't:
- Don't invent fake maps, reviews, payments, or mock data, nor use purple gradients, green themes, nested borders, or uppercase kickers.
Do:
- Do preserve role isolation—never render emails in `Technician Workload` or leak dispatcher metrics to technician routes.
- Do use explicit CSS transitions, gate `scale(0.97)` on `@media (hover: hover) and (pointer: fine)`, apply `overflow-wrap: anywhere`, and pair `AvatarImage` with `AvatarFallback`.
Full: .impeccable/design-full.md (read a section when you need its detail)
