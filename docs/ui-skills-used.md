# Design Skills Applied (`docs/ui-skills-used.md`)

**Branch:** `ui/complete-redesign`  
**Skill Lockfile:** [`skills-lock.json`](../skills-lock.json) (workspace-local `.agents/` directory is excluded from Git via [`.gitignore`](../.gitignore) to avoid committing ~42 MB / ~1,794 third-party skill files while retaining lockfile hashes and documentation).

---

## 1. Installed Project-Local Skills

All skills were installed project-locally (`npx skills add ... -a antigravity -y`), inspected on disk before using any scripts, and read from their canonical `SKILL.md` and reference documents:

| Skill | Source Repo | Skill Path | Lock Hash Prefix | Security / Script Inspection Posture | Primary Application Scope |
|---|---|---|---|---|---|
| `frontend-design` | `anthropics/skills` | `skills/frontend-design/SKILL.md` | `106acf23` | Markdown guidance + `LICENSE.txt`; zero executable scripts | Anti-template aesthetic direction, restrained focal boldness, copy voice, avoiding AI clichés |
| `ui-ux-pro-max` | `nextlevelbuilder/ui-ux-pro-max-skill` | `.claude/skills/ui-ux-pro-max/SKILL.md` | `7280da91` | Inspected local Python search engine (`scripts/search.py`, `core.py`, `design_system.py`) querying bundled local CSVs with stdlib Python 3.12 | Palette/typography synthesis, chart accessibility rules, Next.js/Tailwind/shadcn stack rules |
| `design-taste-frontend` | `Leonxlnx/taste-skill` | `skills/taste-skill/SKILL.md` | `974e1bb8` | **Guidance read only.** Inspected frontmatter (`Stop` hook) and security scanner flags (`Gen Critical / Snyk Med`); zero scripts executed (`gate.mjs`/`start.mjs` intentionally not run) | Public entry page (`/`) craft: concise category-first hero copy, real product UI preview, equal edges, no filler marketing fluff |
| `impeccable` | `pbakaus/impeccable` | `.agents/skills/impeccable/SKILL.md` | `73e175dd` | **Markdown references read only.** Binary launcher/remote download not executed (`operate.md`, `craft-floor.md`, `new-work-world.md`, `critique.md`, `critique-rubric.md`, `audit.md`, `animate.md` read directly) | **Operate** vs **Persuade** surface separation, cognitive-load limits, craft floor (no one-sided border stripes, no fake kickers, tabular-nums, native browser surface polish) |
| `emil-design-eng` | `emilkowalski/skills` | `skills/emil-design-eng/SKILL.md` | `42d95d17` | Pure Markdown skill (`1` file); zero scripts | Motion timing (`120–240ms`), strong `ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`), `:active` press scale (`0.97`), compositor-only animations, `@media (hover: hover) and (pointer: fine)` |
| `break-ui` | `emilkowalski/skills` | `skills/break-ui/SKILL.md` | `3dbc009c` | Markdown skill + `CATALOG.md`; zero scripts | Adversarial stress-testing against long customer names, long addresses, 0/1 pluralization, empty queues, and narrow `390px` viewports |
| `web-design-guidelines` | `vercel-labs/agent-skills` | `skills/web-design-guidelines/SKILL.md` | `c0a42a03` | Markdown guidelines + `references/command.md`; zero scripts | Accessibility (`aria-label`, skip links, `:focus-visible`), form semantics (`autocomplete`, inline validation, unsaved-changes guard), typography & safe wrapping |

---

## 2. Executed `ui-ux-pro-max` Design Intelligence Queries

Executed locally via `python .agents/skills/ui-ux-pro-max/scripts/search.py`:

1. `python ".agents/skills/ui-ux-pro-max/scripts/search.py" "field service operations dispatch logistics dashboard" --design-system --variance 6 --motion 4 --density 7 -p "Field Service Dispatch" -f markdown`
   - Recommended **Real-Time / Operations** + **Minimalism & Swiss Style** pattern: crisp contrast, clean grid geometry, structured operational KPI clarity, status palette, avoiding generic purple/pink gradients or decorative clutter.
2. `python ".agents/skills/ui-ux-pro-max/scripts/search.py" "modern enterprise dashboard clean geometric" --domain typography`
   - Highlighted **Plus Jakarta Sans** (`Enterprise SaaS Mobile` single-family sans with high legibility across desktop and field mobile) alongside monospace pairings for dense telemetry.
3. `python ".agents/skills/ui-ux-pro-max/scripts/search.py" "field service palette logistics" --domain color`
   - Returned deep operational navy/slate anchor (`#0F172A` / `#1E293B`), crisp tracking cobalt blue (`#2563EB`), and safety/alert orange (`#EA580C`) against clean high-contrast neutral backgrounds.
4. `python ".agents/skills/ui-ux-pro-max/scripts/search.py" "time series daily bar chart" --domain chart` & `"completion bar chart status breakdown" --domain chart`
   - Enforced keyboard-accessible chart values, direct count/date visibility without hover dependency, and pairing visual bars with accessible tabular/textual fallbacks.
5. `python ".agents/skills/ui-ux-pro-max/scripts/search.py" "data table filter accessibility" --domain ux` & `"error summary validation" --domain ux`
   - Required responsive mobile handling without losing actions, wrap-safe filter chips, preserved form state on error, and explicit `role="alert"` error summaries + inline field feedback.
6. `python ".agents/skills/ui-ux-pro-max/scripts/search.py" "app router client state" --stack nextjs` & `"dialog table badge" --stack shadcn`
   - Guided App Router file conventions (`loading.tsx`, `not-found.tsx`, `error.tsx`), semantic HTML table structures, and Radix-backed accessible dialog primitives.

---

## 3. Concrete Takeaways Synthesized into the Redesign

- **Two distinct surface modes (`impeccable` `Persuade` vs `Operate` + `design-taste-frontend`):**
  - Public entry (`/`) uses editorial clarity: plain category-first headline, single clear hard fact (zero overlapping schedules, immutable timeline, instant dispatch), a cohesive custom visual illustration showing dispatch-to-field coordination, and clear dispatcher/technician sign-in paths—without bloated SaaS marketing sections.
  - Sign-in (`/login`) pairs calm architectural structure with trustworthy form feedback and crisp password-visibility ergonomics.
  - All authenticated routes (`/dashboard`, `/jobs`, `/jobs/[id]`, `/bulk-dispatch`, `/alerts`, `/technicians`, `/my-jobs`) operate in **Operate** mode: high clarity, restrained warm/cool neutral hierarchy, unmistakable status/priority scannability, zero decorative motion delays on repeat workflows, and mobile-first field usability for technicians.
- **Anti-template discipline (`frontend-design` + `impeccable/reference/craft-floor.md`):**
  - Remove repetitive `ALL-CAPS` kickers (`OPERATIONS PORTAL`) above headings, remove raw schema/code identifiers from copy, remove inline one-sided border accent bars, add real icons + custom SVG empty states, enforce `tabular-nums` on every count, duration, quantity, and timestamp column, and style focus rings, selection, and scrollbars from the design tokens.
- **Responsive table/card ergonomics (`break-ui` + `web-design-guidelines`):**
  - Eliminate horizontal clipping of row `Actions` on `/jobs` at `1440px` and `1024px`, eliminate hidden columns on mobile `390px` for dispatchers and field technicians (`/my-jobs`, `/jobs`, `Parts Used`), handle long customer names/addresses (`Apex Multi-Specialty Diagnostic & Critical Care Hospital Wing B`) cleanly with `min-w-0` + wrap/tooltip hierarchy, and keep a 14-day chart readable across all viewports without truncating recent days.
- **Restrained physical motion (`emil-design-eng`):**
  - Limit interactive transitions to `120–240ms` using `cubic-bezier(0.23, 1, 0.32, 1)`, subtle `:active` press scale (`0.97`), compositor-only `transform`/`opacity` animations gated behind `prefers-reduced-motion`, and zero animations on keyboard-heavy repetitive filter/table actions.
