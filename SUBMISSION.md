# Submission

## Status Summary

- **Session 6 Deployment & Verification Status:** **COMPLETE** (hosted PostgreSQL `neondb` on Neon AWS `ap-southeast-1`, NestJS API on Render `singapore`, and Next.js App Router + BFF on Vercel are deployed, migrated, seeded with the 37-job demo dataset, verified end-to-end against the live HTTPS deployment at `2026-12-01 19:21–19:22 IST`, and covered by passing local tests and GitHub Actions CI).
- **Post-Deployment Credential Rotation:** The Neon database password was rotated in the Neon Console (`2026-12-01`) after initial provisioning, and a live probe of [`/health`](https://field-dispatch-service.onrender.com/health) at `2026-12-01T18:07:30.304Z` returned `200 OK` (`{"status":"ok","database":"connected"}`), confirming hosted Render API connectivity (`https://field-dispatch-service.vercel.app/login` also returned `200 OK`).

---

## Links

- **GitHub repository:** https://github.com/shivkantdhakre/field-dispatch-service
- **Live frontend URL:** https://field-dispatch-service.vercel.app
- **Public API URL:** https://field-dispatch-service.onrender.com
- **API health endpoint URL:** https://field-dispatch-service.onrender.com/health
- **Verified CI & production migration runs (through commit `e489a243a086d6509372b40d6321a91b99f89a7f`):**
  - CI pipeline (`e489a24`): https://github.com/shivkantdhakre/field-dispatch-service/actions/runs/46645263065
  - Production migration workflow (`e489a24`): https://github.com/shivkantdhakre/field-dispatch-service/actions/runs/46648259153

---

## Notes for the reviewer

- **Assignment demonstration notice:** This system is designed and configured for a free-tier assignment demonstration, **not** as a production service for real customer or personal data.
- **Free-tier cold starts & sleep policies:**
  - **Render (Free Web Service):** Spins down after ~15 minutes of inactivity; the first request after idle time typically incurs a ~50-second cold start. If the first page load or sign-in takes a moment after idle time, wait briefly or warm [`/health`](https://field-dispatch-service.onrender.com/health).
  - **Managed PostgreSQL (Neon Free):** Suspends idle compute after ~5 minutes of inactivity (waking in a few seconds).
- **Reproducible deployment configuration:** Infrastructure definitions and runbook remain in [`render.yaml`](render.yaml), [`.github/workflows/migrate-production.yml`](.github/workflows/migrate-production.yml), and [`docs/deployment.md`](docs/deployment.md).

---

## Demo login credentials

> **Public Demo Account Notice:** These accounts are intended **exclusively** for public demonstration of the Field Service Dispatch system and must **never** be reused anywhere else. No database URLs, JWT secrets, HMAC secrets, or infrastructure tokens are committed to Git. All 6 accounts below are seeded in Neon PostgreSQL (`neondb`) with `Argon2id` password hashes and unique random demo passwords.

| Role | Name | Email | Password | Intended Demo Purpose |
|---|---|---|---|---|
| `DISPATCHER` | Meera Deshmukh | `dispatcher@dispatch-demo.example` | `Demo!FcXfcllY3EkK` | Full queue, dashboard KPIs, bulk dispatch, CSV export, late alerts |
| `TECHNICIAN` | Arjun Nair | `arjun.nair@dispatch-demo.example` | `Demo!IaQKTYM-sI9K` | Active `ON_SITE` today job, completed today job, future adjacent slots, dismissed late alert |
| `TECHNICIAN` | Priya Sharma | `priya.sharma@dispatch-demo.example` | `Demo!y3VMlUUdkrFz` | Active `EN_ROUTE` today job, overdue `ON_SITE` alert, future scheduled work |
| `TECHNICIAN` | Rohan Das | `rohan.das@dispatch-demo.example` | `Demo!iWBqtEwCoWNJ` | Multi-tech today job, overdue `EN_ROUTE` alert, reassignment history |
| `TECHNICIAN` | Ananya Iyer | `ananya.iyer@dispatch-demo.example` | `Demo!Y7oIUnAd1dWx` | Multi-tech today job, re-alerted `v2` overdue job, future scheduled work |
| `TECHNICIAN` | Vikram Patel | `vikram.patel@dispatch-demo.example` | `Demo!87OL_Ao8Q6NN` | Historical completed work with `0` active jobs (zero-workload dashboard check) |

---

## Stack

| Layer | Technology & Version | Why |
|---|---|---|
| Monorepo & Runtime | `pnpm` `10.6.5`, Node.js `22` (`>=20` engines) | Strict workspace dependency isolation matching CI |
| Frontend & BFF | Next.js `15.5.29` (App Router), React `19.2.9`, TypeScript `5.9.3`, Tailwind CSS `4.3.5` | Server-side rendering + explicit same-origin BFF Route Handlers for `HttpOnly` cookie auth |
| Backend API | NestJS `11.2.12`, TypeScript `5.9.3`, Argon2 (`0.45.2`, Argon2id), Passport JWT | Modular monolith with DTO whitelisting, fail-closed guards, and ACID transactions |
| Database & ORM | PostgreSQL `17`, Prisma `6.19.3` | Row-level `SELECT ... FOR UPDATE` locking, partial unique indexes, `CHECK` constraints, append-only trigger |
| Testing & CI | Jest `29.7.0`, Supertest, Playwright `1.65.1` (Chromium), GitHub Actions | Real PostgreSQL integration/concurrency suites + headless browser E2E verification |
| Hosted Cloud | Vercel (Frontend + BFF), Render (NestJS API in `singapore`), Neon (Managed PostgreSQL 17 in AWS `ap-southeast-1`) | Free-tier separation matching SSR/BFF, stateful Node API, and relational PostgreSQL |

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
                                                    Managed PostgreSQL 17 (Neon Direct Endpoint)
```

- **Where each component runs:**
  - `apps/web` runs on Vercel (Root Directory `apps/web`, Node.js 22, `https://field-dispatch-service.vercel.app`) serving App Router pages and explicit same-origin `/api/*` BFF handlers.
  - `apps/api` runs on Render (`singapore`, repository root, `0.0.0.0:$PORT`, `https://field-dispatch-service.onrender.com`) executing NestJS controllers, validation pipes, JWT/RBAC guards, scheduling locks, dashboard queries, and `/health` (`SELECT 1`).
  - PostgreSQL runs on Neon (`neondb` in AWS `ap-southeast-1`, direct non-`-pooler` TLS endpoint) holding all relational state, constraints, and triggers.
- **Why the browser never calls the NestJS API directly:**
  - Keeping browser traffic strictly inside the same-origin Next.js BFF keeps JWT access tokens inside an `HttpOnly`, `Secure` (in production), `SameSite=Lax`, `Path=/` cookie (never exposed to `localStorage` or browser JSON), prevents cross-site cookie loss between Vercel and Render domains, enforces exact `Origin`/`Referer` validation against `APP_ORIGIN`, signs client IP headers with `BFF_CLIENT_IP_SECRET`, and allows NestJS to omit browser CORS headers entirely.
  - See [`docs/architecture.md`](docs/architecture.md) for full request paths and authorization matrices.

---

## Seeded demo data

All customer names, site addresses, work descriptions, notes, and user accounts generated by [`apps/api/prisma/seed.ts`](apps/api/prisma/seed.ts) and [`apps/api/prisma/demo-dataset.ts`](apps/api/prisma/demo-dataset.ts) are **100% fictional**.

### Dataset Coverage & Verified Record Counts (Hosted Neon `neondb` + Local Isolated Test DB)

Verified both via local twice-run execution against `field_service_dispatch_test` and live execution against Neon PostgreSQL `neondb` (`AWS ap-southeast-1`, `APP_TIMEZONE=Asia/Kolkata`). During hosted seeding, an initial `-pooler` connection created the `6` demo accounts before hitting `Transaction API error: Transaction not found` during an interactive transaction; switching to the Neon direct endpoint for `prisma migrate status` and re-running `seed.ts` recovered idempotently without duplicating users (`created=0, unchanged=6`) and populated the full 37-job dataset cleanly:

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
| GitHub Actions CI & Production Migration (`e489a243a086d6509372b40d6321a91b99f89a7f`) | Passed | CI run [`46645263065`](https://github.com/shivkantdhakre/field-dispatch-service/actions/runs/46645263065) and Migrate Production Database run [`46648259153`](https://github.com/shivkantdhakre/field-dispatch-service/actions/runs/46648259153) succeeded on `main` |

### Cloud Verification (Executed Live Against Vercel, Render & Neon on 2026-12-01, 19:04–19:22 IST)

| Check | Status | Observed Result |
|---|---|---|
| Managed PostgreSQL (Neon `ap-southeast-1`) & migrations | **Passed** | Direct Neon endpoint `neondb`: `prisma migrate status` confirmed all `4` committed migrations up to date (`2026-12-01`), and GitHub Actions `Migrate Production Database` run [`46648259153`](https://github.com/shivkantdhakre/field-dispatch-service/actions/runs/46648259153) succeeded (`conclusion: success`). |
| Hosted demo dataset seeding (`apps/api/prisma/seed.ts`) | **Passed** | Executed with `NODE_ENV=production`, `ALLOW_PRODUCTION_SEED=true`, `SEED_TARGET_DATABASE=neondb`: `users=6` (`created=0, unchanged=6` on recovery run), `jobs_created=37`, `assignments_created=31`, `parts_created=21`, `events_created=153`, `dismissals_created=2`. |
| Render API deployment & live HTTPS `/health` | **Passed** | `GET https://field-dispatch-service.onrender.com/health` returned `200 OK` (`{"status":"ok","database":"connected"}`); measured initial probe `1141ms` (from idle/first TLS connect at `19:04:26 IST`) and subsequent warm probes `144ms`–`160ms`; direct `/jobs` & `/auth/me` returned `401` with no `Access-Control-Allow-Origin` and no `x-powered-by`. |
| Vercel deployment & BFF cookie security | **Passed** | `https://field-dispatch-service.vercel.app/` and `/login` returned `200 OK`; `POST /api/auth/login` issued `fsd_access_token` with `HttpOnly=true`, `Secure=true`, `SameSite=Lax`, `Path=/`, omitted `accessToken`/`passwordHash` from response JSON, kept `localStorage`/`sessionStorage`/`document.cookie` free of tokens, rejected cross-origin `POST` (`Origin: https://evil.example`) with `403`, and `17` loaded JS chunks exposed zero backend API URLs. |
| Dispatcher end-to-end flows (`/dashboard`, `/jobs`, `/alerts`, `/technicians`, `/bulk-dispatch`, CSV, `409` conflict) | **Passed** | Logged in as Meera Deshmukh; verified `todayDate=2026-12-01`, KPIs (`activeJobs=22`, `unassignedJobs=8`, `inProgressJobs=4`, `completedToday=1`, `lateJobs=4`), `5` tech workload (`Vikram Patel: 0`), 14-day completion chart (`14` completions across gap & active buckets), `/alerts` (`4` active incl. re-alerted `v2`, dismissed `v1` suppressed), `/jobs` search/filter/sort/pagination (`35` non-archived vs `37` with archived), `409 SCHEDULING_CONFLICT` probe on `job-26`, parts/notes/6-event timeline on `job-14` & reassignment timeline on `job-37`, and `/api/reports/daily-dispatch.csv` (`Cache-Control: no-store`, leading `-` neutralized). |
| Technician isolation & multi-account checks + rate limit | **Passed** | Verified Arjun Nair (`/dashboard` Field Workspace, `/my-jobs` scoping, `/alerts` redirect, `403` on dispatcher APIs, `404` on Priya's job, `200` on assigned job), Priya Sharma (`7` jobs incl. `Kalyani Municipal Water Works`), Vikram Patel (`1` `COMPLETED` job, `0` active jobs), and dummy-email `/api/auth/login` throttling (`429` with `Retry-After`). |
| Live Chromium browser hygiene | **Passed** | Completed the entire live suite (`task-599` at `19:22:00 IST`) with `0` console errors, `0` uncaught page errors, `0` 5xx responses, `0` direct browser-to-Render requests, and `0` leaked backend URLs in client JS bundles. |

---

## Free-tier limitations

- **Render Free Web Service:** Spins down after 15 minutes of inactivity (~50-second wakeup on first request), provides 750 compute hours/month across free workspace services, and does not include pre-deploy hooks or persistent local disk.
- **Managed PostgreSQL Free Tier (Neon):** Neon suspends compute after ~5 minutes of inactivity (waking in a few seconds); free plans impose strict storage, connection-count, and automated backup retention limits.
- **Vercel Hobby:** Serverless function execution timeouts and bundle limits apply, and Preview deployments must be isolated from production `APP_ORIGIN` and backend secrets.

---

## Known limitations

- **Unverified CI secret parity after DB rotation:** Live Render `/health` (`200 OK`, `database: connected` at `2026-12-01T18:07:30.304Z`) confirms Render `DATABASE_URL` matches the rotated Neon password, whereas `PRODUCTION_DATABASE_URL` in GitHub Environment `production` is not readable from local Git tooling and has not been re-tested via `.github/workflows/migrate-production.yml` after the rotation.
- **Stateless 15-minute JWT logout trade-off:** `POST /auth/logout` clears the browser `HttpOnly` cookie and `JwtStrategy` checks `user.isActive` against PostgreSQL on every request, while an extracted raw bearer token remains valid until its `15m` expiry unless an explicit token revocation table is introduced later.
- **Per-instance BFF login IP pre-check:** `rate-limit-bff.ts` is process-local in memory across Vercel serverless invocations; durable cross-instance throttling is enforced atomically in PostgreSQL `login_rate_limits` on the NestJS API.

---

## How much time did you actually spend?

**Total across all sessions: ~10 hours 21 minutes** (as recorded per phase in [`docs/plan.md`](docs/plan.md); sub-session estimates marked `~` reflect author-tracked durations):

- **Session 1** (Foundation & Database Design): `1 hour 54 minutes`
- **Session 2 / 2.1 / 2.2** (Auth, BFF, RBAC, Job CRUD, Security & Config Hardening): `~2 hours 2 minutes` (`~1.2 hours` + `~25 minutes` + `~25 minutes`)
- **Session 3 / 3.1 / 3.2** (Technician Assignment, Scheduling Engine, Event Sequencing, Migration Atomicity): `~1 hour 10 minutes` (`~45 minutes` + `~15 minutes` + `~10 minutes`)
- **Session 4 / 4.1** (Lifecycle State Machine, Parts Used, Notes, Timeline, Metadata Sanitizer, CI): `~1 hour 25 minutes` (`~1 hour` + `25 minutes`)
- **Session 5** (Dashboard Analytics, Search/Filter/Sort, Bulk Dispatch, CSV Export, Late Alerts): `~1 hour`
- **Session 6** (Demo Dataset, Hosted Deployment Setup, Cloud Verification & Submission): `2 hours 50 minutes`

## What would you do next, with another 12 hours?

1. Verify `PRODUCTION_DATABASE_URL` in GitHub Environment `production` reflects the rotated Neon password before the next `.github/workflows/migrate-production.yml` run and add a read-only post-rotation smoke check across Vercel + Render + Neon.
2. Add an optional server-side JWT token revocation / refresh-token rotation store (`jti` denylist or opaque session table) so logout invalidates copied bearer tokens immediately.
3. Add explicit `pg_trgm` GIN indexing on job search columns and a scheduled retention cleanup job for expired `login_rate_limits` entries as dataset volume grows beyond demo scale.

## What are you least happy with in this codebase, and why?

1. **Test isolation between `apps/api` and `apps/web`:** Shared BFF security parity tests currently live in `apps/api/test/web-bff-security.spec.ts` rather than a dedicated unit test runner inside `apps/web`, so `apps/web` relies on TypeScript, ESLint, `next build`, and Playwright end-to-end runs instead of standalone fast React/BFF unit tests.
2. **Sequential bulk assignment HTTP latency on cold/remote DB connections:** Executing `AssignmentsService.assign()` sequentially per job (`1..50` jobs) is intentionally deadlock-free and transactionally accurate, but across higher-latency cloud links (e.g., Render `singapore` to a distant DB region) a 50-job batch performs up to 50 sequential DB transactions inside one HTTP request rather than batching pre-checks or streaming progress.
