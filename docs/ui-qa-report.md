# UI/UX Verification & Visual QA Report

## 1. Visual Inspection & Fixes Resolved
Real Chromium screenshots captured via Playwright across production `next start` (`1440x900`, `768x1024`, `390x844`) and Next dev (`1280x800`, `320x720` RTL) caught and resolved the following concrete issues:

1. **Technician Portrait Crop (`vikram-patel.webp`)**: Initial crop retained a partial pressure gauge edge; re-cropped (`400x400` WebP) cleanly to frame a facility specialist without background artifacts.
2. **Tablet Header Wrapping (`768x1024` `/`)**: Top landing navigation links wrapped across multiple lines at `md`; updated breakpoint gating (`lg:flex`) and added `whitespace-nowrap` to brand wordmark and CTA links so `768px` stays cleanly aligned on a single row.
3. **`copy-lint.mjs` Fail (`"effortless"`)**: Landing H1 `"Field dispatch, made effortless."` triggered `FAIL (copy-slop-word)`; updated to `"Field dispatch, made easy."`, yielding `0` `FAIL`s (1 intentional `WARN` retained for real seeded technician name `Priya` from `apps/api/prisma/demo-dataset.ts`).
4. **Cobalt Panel Bottom Contrast (`/login` & `/` CTA Banner)**: `.fsd-hero-sky` faded too light behind checklist/CTA text at panel footers; introduced `.fsd-panel-cobalt` (`linear-gradient(155deg, #164ED8 0%, #1D4ED8 55%, #0369A1 100%)`) preserving readable white-on-blue contrast.
5. **Double Hash Ref in Unassigned Queue (`DispatcherDashboardClient.tsx`)**: Removed redundant leading `#` before `shortJobRef(job.id)` and synchronized initial unassigned badge count with `summary.kpis.unassignedJobs` during board loading.
6. **Strict Mode Selector & Duplication (`TechnicianDashboardClient.tsx`)**: Excluded `jobs[0]` (rendered in the `"Next Active Visit"` spotlight) from repeating inside the card body directly underneath, keeping customer text strictly unique per assigned visit on screen.
7. **Mobile Toggle Wrapping (`LandingInteractiveStage.tsx`)**: Added `whitespace-nowrap` on Step 02 candidate buttons so `"Arjun (Busy)"` and `"Priya (Open)"` remain single-line at `390x844`.
8. **Hero Sky Cloud Anchor & Single Sign-In Cleanup (`apps/web/src/app/page.tsx`, `LandingInteractiveStage.tsx`)**: Placed rendered volumetric cumulus clouds (`sky-clouds.webp`) behind the fanned hero portraits using top-anchored coordinates cleanly above the white Section 2 curve, aligned Steps `01`/`02`/`03` to identical height and embedded top-left number badges, refined asymmetric bento offset + borderless cream-yellow features + edge-to-edge circular team portraits, and consolidated redundant `/login` buttons to a single `Sign in` link in the landing header (`landingLoginLinksCount === 1`).
9. **Mobile Workload Wrapping & Operational Token Unification**: Fixed `"Arjun Nair"` / `"Highest Load"` flex wrapping inside `DispatcherDashboardClient.tsx` so narrow `390px` viewports never clip names, widened `JobPartsPanel.tsx` quantity placeholder visibility, harmonized `JobsListClient.tsx`, `AssignmentModal.tsx`, `JobLifecyclePanel.tsx`, `JobNotesPanel.tsx`, `JobTimelinePanel.tsx`, `JobForm.tsx`, `MyJobsClient.tsx`, `error.tsx`, and `table.tsx` to canonical `#0B1D3A` / `#DCE6F5` / `#F5F8FD` brand tokens (`0` legacy slate tokens remaining in `apps/web/src`), and integrated shadcn `Avatar` badges across job lists, modals, and note timelines.

10. **Hero Reference Fidelity, Responsive Viewports & Motion Verification (`page.tsx`, `LandingNavbar.tsx`, `LandingMotionOrchestrator.tsx`, `LandingInteractiveStage.tsx`, `globals.css`)**:
    - Replaced pill trust badge with symmetrical white laurel wreaths flanking `"Server-enforced RBAC / Dispatcher & Technician"`; removed floating blue hint pill beneath the search bar.
    - Updated hero display face to local `Oswald Variable` (`weight: 600`, `clamp(2.3rem–5.8rem)`) and tuned `.fsd-hero-sky` azure-to-sky gradient.
    - Refactored the hero search bar to twin bordered white slots (`focus-within:ring-2`) + solid royal-blue CTA button with crisp shortened workspace labels (eliminating `"Dispatcher Board · Live Que"` mid-word truncation).
    - Scaled and bottom-anchored the 5-card technician fan behind the curved white bottom transition (`rounded-t-[2rem..3.5rem]`) inside a `100svh` hero stage (`@media (max-height: 800px)` and `@media (max-height: 670px)`), eliminating Section 2 fold intrusion.
    - Eliminated bounded-container cloud edge seams using full-width radial-masked `sky-clouds.webp` depth layers, fixed `390x844` mobile header overflow & outer card edge clipping, and expanded `768x1024` tablet card proportions.
    - Added GSAP (`SplitText`, `ScrollTrigger`, `@gsap/react`), `Lenis` (`gsap.ticker` synced), fine-pointer parallax, ambient cloud drift, and `motion/react` springs under `gsap.matchMedia('(prefers-reduced-motion: no-preference)')`.

## 2. Browser Responsive, Accessibility & Stress Audits
- **Hero & Scaling Viewports Verified Clean (`0px` overflow, `0` console/page errors)**: `1440x900`, `1366x768`, `1440x750`, `1152x648` (125% scaling), `1093x614` (125% 1366p), `960x580` (150% scaling), `911x512` (150% 1366p), `768x1024` (tablet), `390x844` (mobile + menu dropdown), sticky scroll (`data-scrolled="true"`), and `prefers-reduced-motion: reduce`.
- **Authenticated App Viewports Checked Clean (`0px` overflow)**: `1440x900`, `1280x800`, `1024x768`, `768x1024`, `390x844` across `/`, `/login`, `/dashboard` (Dispatcher & Technician), `/jobs`, `/alerts`, `/technicians`, `/bulk-dispatch`, `/jobs/[id]`, `/jobs/[id]/edit`, `/jobs/new`, and `/my-jobs`.
- **Fonts & Assets Verified**: Web fonts `oswald:200 700`, `barlowCondensed:800`, `onest:100 900`, and `jetBrainsMono:100 800` reported `status === 'loaded'`; all rendered `<img>` nodes on `/` resolved with `complete === true` and `naturalWidth > 0`.

## 3. Security & Backend Integrity Guardrails
- Verified zero diff under `apps/api/src` and `apps/api/prisma/schema.prisma` (`git diff --exit-code main -- apps/api/src apps/api/prisma/schema.prisma`).
- Verified technician scope concealment (`Status Breakdown`, `Technician Workload`, dispatcher endpoints, and unassigned jobs remain hidden/403-protected for technician accounts).
- Verified `impeccable detect src --json` (`[]`), `impeccable doctor` (no drift), `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, and `pnpm --filter web test:e2e` pass cleanly after final edits.
