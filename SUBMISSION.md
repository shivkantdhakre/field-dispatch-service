# Submission

## Status Summary

- **Session 6 Repository & Verification Status:** **PARTIALLY COMPLETE** (all code, demo seed architecture, tests, deployment blueprints, manual migration workflow, runbook, local verification, and GitHub Actions CI pass; cloud database/API/frontend provisioning and live HTTPS smoke checks remain pending manual execution on authenticated provider accounts).
- **Cloud Access Blocker Observed:** On the local workstation used to finalize Session 6, `vercel whoami` was unauthenticated, `gh` / `render` / `neonctl` / `supabase` CLIs were not installed, and Chrome remote debugging (`DevToolsActivePort`) was unavailable, preventing automated cloud resource provisioning or live browser deployment verification.

---

## Links

- **GitHub repository:** https://github.com/shivkantdhakre/field-dispatch-service
- **Live frontend URL:** _Pending manual Vercel deployment — see [`docs/deployment.md`](docs/deployment.md)_
- **Public API URL:** _Pending manual Render deployment (`render.yaml`) — see [`docs/deployment.md`](docs/deployment.md)_
- **API health endpoint URL:** _Pending manual Render deployment (`<api-url>/health`)_
- **Verified CI run (implementation & tests commit `484f16c00444c1e435c049644a0b560ebf4cc433`):** https://github.com/shivkantdhakre/field-dispatch-service/actions/runs/46644381360

---

## Notes for the reviewer

- **Assignment demonstration notice:** This system is designed and configured for a free-tier assignment demonstration, **not** as a production service for real customer or personal data.
- **Free-tier cold starts & sleep policies:**
  - **Render (Free Web Service):** Spins down after ~15 minutes of inactivity; the first request after idle time typically incurs a ~50-second cold start.
  - **Managed PostgreSQL (Neon / Supabase Free):** Neon suspends idle compute after ~5 minutes (waking in a few seconds); Supabase pauses free projects after 7 days of inactivity (requiring manual resume in the Supabase dashboard).
- **Completing the cloud deployment:** Everything needed to provision the hosted environment reproducibly is committed in [`render.yaml`](render.yaml), [`.github/workflows/migrate-production.yml`](.github/workflows/migrate-production.yml), and [`docs/deployment.md`](docs/deployment.md).

---

## Demo login credentials

> **Public Demo Account Notice:** These accounts are intended **exclusively** for public demonstration of the Field Service Dispatch system and must **never** be reused anywhere else. No plaintext passwords, database URLs, or infrastructure secrets are committed to Git. Once the hosted PostgreSQL database is provisioned, migrated, and seeded via `apps/api/prisma/seed.ts` (see [`docs/deployment.md`](docs/deployment.md)), record the generated unique random passwords for each account below.

| Role | Name | Email | Password | Intended Demo Purpose |
|---|---|---|---|---|
| `DISPATCHER` | Meera Deshmukh | `dispatcher@dispatch-demo.example` | _Pending cloud seed execution_ | Full queue, dashboard KPIs, bulk dispatch, CSV export, late alerts |
| `TECHNICIAN` | Arjun Nair | `arjun.nair@dispatch-demo.example` | _Pending cloud seed execution_ | Active `ON_SITE` today job, completed today job, future adjacent slots, dismissed late alert |
| `TECHNICIAN` | Priya Sharma | `priya.sharma@dispatch-demo.example` | _Pending cloud seed execution_ | Active `EN_ROUTE` today job, overdue `ON_SITE` alert, future scheduled work |
| `TECHNICIAN` | Rohan Das | `rohan.das@dispatch-demo.example` | _Pending cloud seed execution_ | Multi-tech today job, overdue `EN_ROUTE` alert, reassignment history |
| `TECHNICIAN` | Ananya Iyer | `ananya.iyer@dispatch-demo.example` | _Pending cloud seed execution_ | Multi-tech today job, re-alerted `v2` overdue job, future scheduled work |
| `TECHNICIAN` | Vikram Patel | `vikram.patel@dispatch-demo.example` | _Pending cloud seed execution_ | Historical completed work with `0` active jobs (zero-workload dashboard check) |

---

## Stack

| Layer | Technology & Version | Why |
|---|---|---|
| Monorepo & Runtime | `pnpm` `10.6.5`, Node.js `22` (`>=20` engines) | Strict workspace dependency isolation matching CI |
| Frontend & BFF | Next.js `15.5.29` (App Router), React `19.2.9`, TypeScript `5.9.3`, Tailwind CSS `4.3.5` | Server-side rendering + explicit same-origin BFF Route Handlers for `HttpOnly` cookie auth |
| Backend API | NestJS `11.2.12`, TypeScript `5.9.3`, Argon2 (`0.45.2`, Argon2id), Passport JWT | Modular monolith with DTO whitelisting, fail-closed guards, and ACID transactions |
| Database & ORM | PostgreSQL `17`, Prisma `6.19.3` | Row-level `SELECT ... FOR UPDATE` locking, partial unique indexes, `CHECK` constraints, append-only trigger |
| Testing & CI | Jest `29.7.0`, Supertest, Playwright `1.65.1` (Chromium), GitHub Actions | Real PostgreSQL integration/concurrency suites + headless browser E2E verification |
| Target Hosting | Vercel (Frontend + BFF), Render (NestJS API in `singapore`), Neon or Supabase (Managed PostgreSQL) | Free-tier separation matching SSR/BFF, stateful Node API, and relational PostgreSQL |

---

## Architecture

```text
Browser ──(HTTPS + HttpOnly Cookie + Same-Origin /api/*)──▶ Next.js BFF (Vercel)
                                                                │
                                            Server-to-Server REST JSON (Bearer JWT + Signed Client IP)
                                                                ▼
                                                          NestJS API (Render, 0.0.0.0:$PORT)
                                                                │
                                                      Prisma 6 + ACID Transactions (TLS)
                                                                ▼
                                                    Managed PostgreSQL 17 (Neon / Supabase)
```

- **Where each component runs:**
  - `apps/web` runs on Vercel (Root Directory `apps/web`, Node.js 22) serving App Router pages and explicit same-origin `/api/*` BFF handlers.
  - `apps/api` runs on Render (`singapore`, repository root, `0.0.0.0:$PORT`) executing NestJS controllers, validation pipes, JWT/RBAC guards, scheduling locks, dashboard queries, and `/health` (`SELECT 1`).
  - PostgreSQL runs on a dedicated managed PostgreSQL 17 instance (Neon direct TLS endpoint or Supabase Session Pooler on port `5432`) holding all relational state, constraints, and triggers.
- **Why the browser never calls the NestJS API directly:**
  - Keeping browser traffic strictly inside the same-origin Next.js BFF keeps JWT access tokens inside an `HttpOnly`, `Secure` (in production), `SameSite=Lax`, `Path=/` cookie (never exposed to `localStorage` or browser JSON), prevents cross-site cookie loss between Vercel and Render domains, enforces exact `Origin`/`Referer` validation against `APP_ORIGIN`, signs client IP headers with `BFF_CLIENT_IP_SECRET`, and allows NestJS to omit browser CORS headers entirely.
  - See [`docs/architecture.md`](docs/architecture.md) for full request paths and authorization matrices.

---

## Seeded demo data

All customer names, site addresses, work descriptions, notes, and user accounts generated by [`apps/api/prisma/seed.ts`](apps/api/prisma/seed.ts) and [`apps/api/prisma/demo-dataset.ts`](apps/api/prisma/demo-dataset.ts) are **100% fictional**.

### Dataset Coverage & Verified Record Counts (Local Isolated PostgreSQL Verification)

Verified by running `apps/api/prisma/seed.ts` twice via `ts-node` against isolated `field_service_dispatch_test` (`Asia/Kolkata`) and inspecting PostgreSQL counts (cloud database seeding remains pending provider provisioning):

| Entity | Count | Details |
|---|---|---|
| Demo users | `6` | `1` active `DISPATCHER` + `5` active `TECHNICIAN` accounts (Argon2id hashed, unique normalized emails) |
| Jobs | `37` | `12` historical completed over preceding 14 days (with deliberate zero-value gap days), `8` today's queue (`1 COMPLETED`, `1 ON_SITE`, `1 EN_ROUTE`, `1` multi-tech `ASSIGNED`, `4` bulk-eligible `UNASSIGNED` including realistic leading-hyphen CSV check), `9` future (`Day +1`/`Day +2`, including adjacent back-to-back windows and bulk-conflict probes), `5` overdue late-alert scenarios (`4` visible incl. `1` re-alerted `v2`, `1` suppressed `v1`), `2` archived, `1` reassigned future job |
| Assignments | `31` | Active single/multi-tech assignments + historical soft-unassignment row (`unassignedAt >= assignedAt`), zero overlapping active windows |
| Part usages | `21` | `DECIMAL(10,2)` part lines attached across all completed jobs and active `ON_SITE` jobs |
| Timeline events | `153` | Strictly increasing per-job `eventSequence` (`1..N`) matching `lastEventSequence`, covering `JOB_CREATED`, `JOB_UPDATED`, `JOB_ARCHIVED`, `TECHNICIAN_ASSIGNED`, `TECHNICIAN_UNASSIGNED`, `STATUS_CHANGED`, `PART_RECORDED`, `NOTE_ADDED`, `JOB_COMPLETED` |
| Late-alert dismissals | `2` | `1` current-version (`v1`) suppression + `1` historical (`v1`) dismissal on a job later rescheduled to `v2` (demonstrating automatic re-alerting) |

Repeat execution returned `jobs_created=0, jobs_unchanged=37` without duplicating records, rotating passwords, reactivating inactive accounts, or overwriting user-created records.

---

## Goal checklist

| # | Goal | Status | Notes |
|---|---|---|---|
| 1 | Accounts and roles (`DISPATCHER` / `TECHNICIAN`) | Complete | Email/password login (`Argon2id`), `HttpOnly` BFF cookie auth, JWT + live DB active/role validation, PostgreSQL-backed login throttling, server-side RBAC, `GET /technicians`, `/my-jobs` isolation, and active-assignment `404` concealment. |
| 2 | Jobs (create, edit, archive, restore, queue) | Complete | Dispatchers create, view, edit (including descriptive corrections on `COMPLETED` jobs with `FOR UPDATE` + `expectedUpdatedAt` concurrency safety and schedule-change overlap checks), archive, restore, assign, bulk-assign, and export daily CSV sheets. |
| 3 | Parts used | Complete | `POST/GET /jobs/:jobId/parts`, decimal-safe `DECIMAL(10,2)` (`0.01..99999999.99`), atomic `PartUsage` + `PART_RECORDED` event logging, completion gate (`>= 1` part), and paginated UI (`Load older parts`). |
| 4 | Job lifecycle with rules | Complete | Forward-only state machine (`UNASSIGNED <-> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), `PATCH /jobs/:id/status` with mandatory `expectedUpdatedAt`, job-then-technician completion locking releasing availability, and completion note + parts gate. |
| 5 | Assignment & scheduling overlap prevention | Complete | `POST/PATCH/DELETE /jobs/:jobId/assignments`, `POST /jobs/bulk-assign`, `GET /technicians`, `GET /jobs/my`, 10-step sorted-UUID `FOR UPDATE` locking, half-open `[start, end)` UTC overlap checks, atomic reassignment, and structured `409` conflict details. |
| 6 | Finding jobs (search, filters, sorting, pagination) | Complete | Server-side case-insensitive search (customer, site, description, exact UUID), status/priority/active-technician/`APP_TIMEZONE` date-range filters, allowlisted deterministic sorting, archive toggle, and debounced UI with stale-response cancellation. |
| 7 | Bulk assignment & daily CSV dispatch sheet export | Complete | Dispatcher-only `POST /jobs/bulk-assign` (1–50 unique UUIDs, sequential per-job transactions with partial-success outcomes) and `GET /reports/daily-dispatch.csv` (RFC 4180 UTF-8, `APP_TIMEZONE` local-day bounds, formula-injection neutralization, raw-byte `no-store` BFF streaming). |
| 8 | Dashboard KPIs, breakdowns & 14-day chart | Complete | Dispatcher-only `GET /dashboard/summary` (PostgreSQL KPIs, 5-status breakdown, active technician workload including zero-load technicians without email leakage, and 14-day `completedAt` chart in `APP_TIMEZONE`) + private technician `/dashboard`. |
| 9 | Immutable job history timeline | Complete | `job_events` table, `trg_job_events_append_only` DB trigger, deterministic per-job `event_sequence`, `NOTE_ADDED` notes, `eventSequence DESC` paginated reads, and strict event-type metadata allowlist sanitization (`sanitizeEventMetadata`). |
| 10 | Running-late alerts & versioned dismissal | Complete | Derived `scheduledStartAt + estimatedDurationMinutes` check against PostgreSQL `clock_timestamp()`, `(job_id, schedule_version)` idempotent dismissal (`ON CONFLICT DO NOTHING`, `409` stale version refresh, reappearing on schedule bumps), `/alerts`, and live `AppShell` badge. |

---

## Verification evidence

### Local & CI Verification (Executed and Passing)

| Check | Result | Details |
|---|---|---|
| `pnpm install --frozen-lockfile` | Passed | Workspace lockfile in sync (`pnpm@10.6.5`, Node `v22.14.0`) |
| `pnpm prisma:validate` & `pnpm prisma:status` | Passed | Schema valid; 4 committed migrations applied on local dev DB (`field_service_dispatch` on `localhost:5433`) |
| `pnpm prisma:generate` | Passed | Prisma Client `6.19.3` generated |
| `pnpm typecheck` | Passed | `apps/api` and `apps/web` `tsc --noEmit` clean |
| `pnpm lint` | Passed | `apps/api` (`tsc --noEmit`) and `apps/web` (`eslint .`) clean |
| `pnpm build` | Passed | `nest build` and `next build` succeeded |
| `pnpm test` | Passed | **17 suites, 120 tests passed** against isolated `field_service_dispatch_test` (`dispatch_test`), including `env.config.spec.ts` (`PORT` vs `API_PORT`), `health.controller.spec.ts` (`200`/`503`), `seed.spec.ts`, and `seed-safety.e2e-spec.ts` (idempotency, crash recovery, API checks) |
| `pnpm --filter web test:e2e` | Passed | **4 Playwright Chromium browser specs passed** (`session3-browser.spec.ts`, `session4-browser.spec.ts` x2, `session5-browser.spec.ts`) against live `next start` + `apps/api/dist/main.js` + `field_service_dispatch_test` |
| Live `dist/main.js` `PORT` & `/health` check | Passed | Verified `PORT=3911` overrides `API_PORT=3001`, binds `0.0.0.0:3911`, `/health` returns `200` connected / `503` unreachable DB, `PORT=invalid` exits `1`, `/jobs` & `/auth/me` return `401` |
| CLI Seed Idempotency Check (`ts-node prisma/seed.ts`) | Passed | Twice-run CLI check against `field_service_dispatch_test`: Run 1 created 6 users / 37 jobs / 153 events; Run 2 created 0 duplicates (`jobs_unchanged=37`) |
| GitHub Actions CI (`484f16c00444c1e435c049644a0b560ebf4cc433`) | Passed | https://github.com/shivkantdhakre/field-dispatch-service/actions/runs/46644381360 |

### Cloud Verification (Pending Manual Provider Provisioning)

| Check | Status |
|---|---|
| Managed PostgreSQL provisioning & `prisma migrate deploy` | **Not Executed** (Neon/Supabase account access unavailable from workstation) |
| Render API deployment & live HTTPS `/health` + cold-start check | **Not Executed** (Render account access unavailable from workstation) |
| Vercel frontend deployment & `APP_ORIGIN` / `BACKEND_API_URL` wiring | **Not Executed** (`vercel` CLI unauthenticated; browser remote debugging inactive) |
| Hosted demo dataset seeding & read-only count check | **Not Executed** (requires hosted PostgreSQL provisioning first) |
| Live HTTPS Dispatcher/Technician UI & Security Smoke Tests | **Not Executed** (requires live Vercel + Render deployment URLs) |

---

## Free-tier limitations

- **Render Free Web Service:** Spins down after 15 minutes of inactivity (~50-second wakeup on first request), provides 750 compute hours/month across free workspace services, and does not include pre-deploy hooks or persistent local disk.
- **Managed PostgreSQL Free Tier (Neon / Supabase):** Neon suspends compute after ~5 minutes of inactivity; Supabase pauses free projects after 7 days of inactivity; free plans impose strict storage, connection-count, and automated backup retention limits.
- **Vercel Hobby:** Serverless function execution timeouts and bundle limits apply, and Preview deployments must be isolated from production `APP_ORIGIN` and backend secrets.

---

## Known limitations

- **Cloud deployment pending provider authentication:** All repository code, port binding, seed architecture, deployment manifests, migration workflow, runbook, local tests, Playwright E2E, and GitHub Actions CI are verified green, while actual cloud provisioning and live HTTPS smoke testing require operator login to Neon/Supabase, Render, and Vercel per [`docs/deployment.md`](docs/deployment.md).
- **Stateless 15-minute JWT logout trade-off:** `POST /auth/logout` clears the browser `HttpOnly` cookie and `JwtStrategy` checks `user.isActive` against PostgreSQL on every request, while an extracted raw bearer token remains valid until its `15m` expiry unless an explicit token revocation table is introduced later.
- **Per-instance BFF login IP pre-check:** `rate-limit-bff.ts` is process-local in memory across Vercel serverless invocations; durable cross-instance throttling is enforced atomically in PostgreSQL `login_rate_limits` on the NestJS API.

---

## How much time did you actually spend?

_Session 1 was recorded at 1 hour 54 minutes in [`docs/plan.md`](docs/plan.md); total combined time across Sessions 2–6 was not externally tracked and is left to be filled in by the author._

## What would you do next, with another 12 hours?

1. Execute the cloud provisioning, `migrate-production.yml` workflow, explicit production demo seeding, and live HTTPS cold-start + security smoke checks from [`docs/deployment.md`](docs/deployment.md) and update the URLs and public demo credentials above.
2. Add an optional server-side JWT token revocation / refresh-token rotation store (`jti` denylist or opaque session table) so logout invalidates copied bearer tokens immediately.
3. Add explicit `pg_trgm` GIN indexing on job search columns and a scheduled retention cleanup job for expired `login_rate_limits` entries as dataset volume grows beyond demo scale.

## What are you least happy with in this codebase, and why?

1. **Test isolation between `apps/api` and `apps/web`:** Shared BFF security parity tests currently live in `apps/api/test/web-bff-security.spec.ts` rather than a dedicated unit test runner inside `apps/web`, so `apps/web` relies on TypeScript, ESLint, `next build`, and Playwright end-to-end runs instead of standalone fast React/BFF unit tests.
2. **Sequential bulk assignment HTTP latency on cold/remote DB connections:** Executing `AssignmentsService.assign()` sequentially per job (`1..50` jobs) is intentionally deadlock-free and transactionally accurate, but across higher-latency cloud links (e.g., Render `singapore` to a distant DB region) a 50-job batch performs up to 50 sequential DB transactions inside one HTTP request rather than batching pre-checks or streaming progress.
