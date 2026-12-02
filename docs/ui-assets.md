# UI Assets Inventory

All visual assets were created specifically for this redesign, optimized into WebP format under `apps/web/public/images/`, verified to load with `naturalWidth > 0`, and rendered without fabricated screenshots, watermarks, or ungrounded stock links.

## 1. Brand Identity
- `apps/web/src/components/BrandMark.tsx` & `apps/web/src/app/icon.svg`: Geometric four-point field dispatch spark with dual synchronized route arcs in royal cobalt (`#1D4ED8`), sky blue (`#38BDF8` / `#93C5FD`), and butter yellow (`#FEF08A` / `#FACC15`).

## 2. Fanned Hero Portraits & Sky Clouds (`WebP`)
Located in `apps/web/public/images/hero/`:
- `sky-clouds.webp` (`1600x720` RGBA WebP): Layered volumetric cumulus backdrop framing the fanned hero portraits against `.fsd-hero-sky`
- `tech-hvac.webp` (`600x800`)
- `tech-electrical.webp` (`600x800`)
- `tech-lead.webp` (`600x800`)
- `tech-plumbing.webp` (`600x800`)
- `tech-maintenance.webp` (`600x800`)

## 3. Service Discipline & Workflow Photography (`880x656` WebP)
Located in `apps/web/public/images/services/`:
- `cleaning.webp`: Facility cleaning & sanitization (`Facility Cleaning`)
- `electrical.webp`: Commercial panel diagnostics (`Electrical Panels`)
- `plumbing.webp`: Manifold valve & pressurized piping (`Plumbing Systems`)
- `hvac.webp`: Rooftop chiller gauge inspection (`HVAC & Climate`)
- `inspection.webp`: Field safety audit checklist (`Safety Audits`)
- `dispatch-coordinator.webp`: Dispatcher planning screen (`Step 01`)
- `field-diagnostics.webp`: Field execution & closing sign-off (`Step 03`)

## 4. Team Roster Circular Portraits (`400x400` WebP)
Located in `apps/web/public/images/team/` and mapped via `apps/web/src/lib/technician-avatars.ts`:
- `arjun-nair.webp`
- `priya-sharma.webp`
- `rohan-das.webp`
- `ananya-iyer.webp`
- `vikram-patel.webp` (re-cropped cleanly from facility cleaning scene to eliminate gauge edge artifact)

## 5. Custom Empty, Unavailable & Success State SVGs
Maintained in `apps/web/src/components/illustrations/DispatchVisuals.tsx` using unified `#1D4ED8` / `#DBEAFE` / `#FEF08A` / `#0B1D3A` brand fills and strokes:
- `NoJobsIllustration`
- `EmptyFilterIllustration`
- `NoAlertsIllustration`
- `NoPartsIllustration`
- `NoTimelineIllustration`
- `UnavailableStateIllustration`
- `SuccessStateIllustration`
