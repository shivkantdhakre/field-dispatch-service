# Execution Plan

## 1. Six-Session Breakdown

| Session | Focus | Key Deliverables |
|---|---|---|
| **Session 1** | Foundation & Database Design | Monorepo setup (`pnpm`, Next.js, NestJS), Docker Compose PostgreSQL, Prisma schema + custom SQL migrations, `GET /health`, architecture/schema/decisions docs, incremental Git history |
| **Session 2** | Authentication & Core Job Management | Password hashing, JWT `HttpOnly` cookie + Next.js BFF proxy, RBAC guards (`DISPATCHER` vs. `TECHNICIAN`), job CRUD + archive/restore, server-side search/filter/sort/pagination, queue & auth UI |
| **Session 3** | Technician Assignment & Scheduling Engine | 10-step transactional locking protocol (`SELECT ... FOR UPDATE` in sorted UUID order), `[start, end)` overlap validation, last-tech unassignment policy, schedule-change conflict validation, technician "My Jobs" view |
| **Session 4** | Job Lifecycle, Parts Used & Immutable History | State machine (`UNASSIGNED -> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), parts-used recording prior to completion, completion gate (note + >= 1 part), notes & timeline viewer |
| **Session 5** | Dashboard, Bulk Assignment, CSV Export & Late Alerts | Dashboard KPIs + status/technician breakdowns + 14-day chart (`APP_TIMEZONE`), bulk assignment with per-job outcomes, daily CSV export, running-late alerts + versioned dismissal & nav badge |
| **Session 6** | Seed Data, Tests, Deployment & Submission | Seed data, automated scheduling/lifecycle tests, deployment to managed Postgres + Render + Vercel, completed `SUBMISSION.md` |

---

## 2. Build Order and Rationale

1. **Foundation & relational invariants first (Session 1):** Double-booking locks, immutable history triggers, versioned alert dismissals, and timezone/auth boundaries shape every endpoint and must be locked before feature work.
2. **Auth & job management next (Session 2):** All domain endpoints require authenticated role identity and a searchable/paginated job dataset.
3. **Assignment & scheduling before lifecycle/parts (Session 3 before 4):** Lifecycle moves and technician scoping depend on active `job_assignments`.
4. **Aggregations & alerts after core workflows (Session 5):** Dashboard metrics, bulk assignment, CSV export, and late alerts compose across Sessions 2–4 models.
5. **Seed, tests, and cloud deployment last (Session 6):** End-to-end verification and final submission packaging.

---

## 3. Session 1: Objectives, Implementation & Finalisation

### Original Objectives
- Inspect existing workspace and preserve `README.md` and `SUBMISSION.md`.
- Establish `pnpm` monorepo (`apps/web`, `apps/api`) and local PostgreSQL via Docker Compose.
- Author complete Prisma schema and SQL migration(s) with constraints, indexes, and append-only trigger.
- Implement `GET /health` verifying live PostgreSQL connectivity.
- Finalise scheduling concurrency, last-technician unassignment, auth, and `APP_TIMEZONE` architecture before Session 2.
- Complete all five `docs/` files and maintain incremental Git commits.

### Actual Implementation
- Initialized `pnpm` workspace monorepo on `main` with Next.js 15 (`apps/web`), NestJS 11 (`apps/api`), and `docker-compose.yml` (`postgres:17-alpine`, persistent named volume, parameterized `${POSTGRES_PORT:-5432}:5432`).
- Created Prisma schema (`schema.prisma`) and applied two migrations:
  - `20261201000000_init`: all 6 core tables, enums, `ON DELETE RESTRICT` FKs, partial unique index `uq_job_assignments_active_job_technician`, `CHECK` constraints, and trigger `trg_job_events_append_only`.
  - `20261201010000_strengthen_constraints_and_indexes`: added `job_assignments_unassigned_by_id_idx`, `chk_jobs_noncompleted_clears_completion`, and `chk_job_events_metadata_is_object`.
- Added `APP_TIMEZONE=Asia/Kolkata` default + IANA validation and strict `DATABASE_URL` validation in `apps/api/src/common/config/env.config.ts`.
- Added `prisma:status` scripts (`dotenv -e ../../.env -- prisma migrate status`) and ESLint 9 flat-config linting (`eslint .` without deprecation warnings).
- Finalised and documented the 10-step scheduling locking protocol, last-technician unassignment rules, Vercel/Render BFF cookie auth boundary, and `APP_TIMEZONE` reporting strategy.

### Actual Verification Results
- **Docker & PostgreSQL:** `field_service_dispatch_postgres` healthy on port `5433`; both migrations applied (`pnpm prisma:deploy`, `pnpm prisma:status` -> `Database schema is up to date!`, `prisma migrate diff` -> empty diff).
- **Live PG constraint & trigger tests (executed inside rolled-back transaction):** Verified `trg_job_events_append_only` rejects `UPDATE` and `DELETE`; `uq_job_assignments_active_job_technician` blocks duplicate active assignments while allowing re-assignment after unassignment; `CHECK` constraints reject `duration <= 0`, `quantity <= 0`, non-completed `completed_at`, and non-object `metadata`.
- **Health endpoint & Web:** `GET http://localhost:3001/health` verified returning `200 OK` (`{"status":"ok","database":"connected",...}`) with Postgres up and `503 Service Unavailable` (`{"status":"error","database":"disconnected",...}`) with Postgres unreachable; `http://localhost:3000` verified returning `200` with `"Field Service Dispatch"`.
- **Checks & Builds:** `pnpm typecheck`, `pnpm lint`, `pnpm prisma:validate`, `pnpm prisma:generate`, and `pnpm build` (`nest build` + `next build`) all passed with zero errors or warnings.

### What Took Longer Than Expected
- Diagnosing initial Docker Desktop engine startup failure (`com.docker.service` stopped) and resolving port `5432` contention against pre-existing Windows `postgresql-x64-17` via parameterized `POSTGRES_PORT=5433`.
- Resolving Prisma `.env` lookup inside a `pnpm` monorepo (`dotenv -e ../../.env --` and `pnpm exec --`) and Windows DLL locking while `pnpm dev` was running.

### Time Tracking
- **Session 1 estimated time:** ~2 hours
- **Session 1 actual time spent:** 1 hour 54 minutes

### What Remains Blocked / Moves to Session 2
- **Blocked items:** None. All Session 1 verification checks pass.
- **Session 2 scope:** Delivered below.

---

## 4. Session 2: Authentication, RBAC & Core Job Management

### Estimated vs. Actual Time
- **Session 2 estimated time:** ~2.5 hours
- **Session 2 actual time spent:** ~1.2 hours

### Features Implemented
- **Demo user provisioning:** Idempotent [`apps/api/prisma/seed.ts`](../apps/api/prisma/seed.ts) using `SEED_*` env vars, Argon2id hashing, email normalization, and role-conflict rejection; no public registration.
- **NestJS Auth & RBAC (`apps/api`):**
  - `UsersModule` / `UsersService` and `AuthModule` (`POST /auth/login` with `@Throttle` 5/min per IP, `GET /auth/me`, `POST /auth/logout`).
  - `JwtStrategy` (`HS256`, `iss`/`aud`, `sub` claim + live PostgreSQL `isActive` & `role` reload per request), global `JwtAuthGuard` with explicit `@Public()` opt-out (`HealthController`, `AuthController.login`), global `RolesGuard` (`@Roles()`), and global `AllExceptionsFilter`.
  - Startup validation in `env.config.ts` requiring strong `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL`, `APP_ORIGIN`, `DATABASE_URL`, and `APP_TIMEZONE`.
- **Job Management API (`JobsModule`):**
  - `POST /jobs` (`DISPATCHER` only; forces `UNASSIGNED`, `scheduleVersion = 1`, `createdById` from actor; transactional `JOB_CREATED` event).
  - `GET /jobs` (server-side pagination `page`/`pageSize`; `DISPATCHER` gets active queue or `includeArchived=true`; `TECHNICIAN` scoped strictly by active `JobAssignment`).
  - `GET /jobs/:id` (`DISPATCHER` views any; `TECHNICIAN` receives `404` for unassigned jobs).
  - `PATCH /jobs/:id` (`DISPATCHER` only; strict field whitelist; increments `scheduleVersion` only when scheduled start instant or duration changes; transactional `JOB_UPDATED` event with before/after diff).
  - `POST /jobs/:id/archive` and `POST /jobs/:id/restore` (`DISPATCHER` only; atomic `JOB_ARCHIVED` / `JOB_RESTORED` events; `409` on invalid archive state).
- **Next.js BFF & UI (`apps/web`):**
  - Server-only `BACKEND_API_URL` env loader, explicit BFF route handlers (`/api/auth/*`, `/api/jobs*`), `HttpOnly`/`SameSite=Lax`/`Path=/` cookie handling (token never sent to browser JS), exact `Origin`/`Referer` CSRF verification, `no-store` caching.
  - `/login`, responsive role-aware `AppShell` + `/dashboard`, `/jobs` (server-paginated list, archive toggle, role-filtered actions), `/jobs/new`, `/jobs/[id]`, `/jobs/[id]/edit`.

### Features Tested
- Unit tests (`env.config.spec.ts`): 4 passed (valid config, weak/placeholder secret rejection, invalid timezone rejection, TTL parser).
- PostgreSQL integration & E2E tests (`auth-rbac-jobs.e2e-spec.ts` against isolated `field_service_dispatch_test` DB): 12 passed covering login, Argon2id, generic error uniformity, 5/min rate limiting (`429`), missing/invalid/expired JWT, post-token deactivation, dispatcher vs. technician RBAC, technician `404` concealment, forged query/body fields, create/list/detail/edit/archive/restore, `scheduleVersion` instant comparison, transaction rollback on failed event insert, and live `trg_job_events_append_only` trigger rejection.
- Live Next.js BFF + SSR end-to-end checks: verified `/health` (`200`), unauthenticated `/jobs` redirect (`307` -> `/login`), cross-origin CSRF rejection (`403`), BFF login `HttpOnly` cookie issuance without `accessToken` in JSON (`200`), `/api/auth/me`, `/api/jobs` CRUD/archive/restore, SSR `/dashboard`, `/jobs/new`, `/jobs/[id]`, `/jobs/[id]/edit`, logout cookie clearing (`204`), and technician BFF `403` enforcement.
- Full workspace `pnpm typecheck`, `pnpm lint`, `pnpm prisma:validate`, `pnpm prisma:seed` (twice for idempotency), and `pnpm build` passed.

### Unexpected Problems
- Jest's default 5s hook timeout triggered during isolated test-DB `prisma migrate deploy` + Argon2id setup (`testTimeout: 30000` resolved cleanly).
- NestJS `ThrottlerGuard` runs before DTO validation, so invalid login payloads count toward the 5/min IP limit; adjusted test attempt accounting accordingly.
- Next.js (`apps/web`) does not load monorepo root `../../.env` automatically, requiring a server-only fallback loader in `apps/web/src/lib/server-env.ts`.

### Deferred to Later Sessions
- **Session 3:** Technician assignment/reassignment APIs, 10-step concurrency-safe scheduling overlap checks, schedule-change conflict check hook in `JobsService.update`, technician list/assignment UI.
- **Session 4:** Job lifecycle transitions (`EN_ROUTE`, `ON_SITE`, `COMPLETED`), parts recording, completion requirements, full timeline UI.
- **Session 5:** Search/filter/sort on `/jobs`, bulk assignment, CSV dispatch sheet export, dashboard KPIs/14-day chart, running-late alerts & badge.
- **Session 6:** Full demo dataset seeding, Vercel/Render/managed PG deployment, completed `SUBMISSION.md`.

---

## 5. Session 2.1: Security Hardening, Concurrency Corrections & Regression Finalisation

### Estimated vs. Actual Time
- **Session 2.1 estimated time:** ~2 hours
- **Session 2.1 actual time spent:** ~25 minutes

### Issues Discovered
- NestJS enabled permissive `CORS_ORIGIN` (`credentials: true`), letting browser scripts on the frontend origin call `POST /auth/login` directly and bypass Next.js BFF `HttpOnly` token isolation.
- `apps/api/test/helpers/test-db.ts` trusted explicit `TEST_DATABASE_URL` without `_test`/production validation and ran `TRUNCATE ... CASCADE` without re-checking `current_database()`.
- `JobsService` (`update`, `archive`, `restore`) read rows with unlocked `findUnique`, risking lost `scheduleVersion` increments and duplicate transition events under concurrent requests, and blanket-blocked all `COMPLETED` job edits instead of permitting descriptive typo/address fixes.
- `@nestjs/throttler` stored IP counters in memory only and saw the Next.js BFF egress IP instead of end-user client IPs or per-account attempt rates.
- `apps/api/prisma/seed.ts` unconditionally re-enabled existing users (`isActive: true`) and could overwrite passwords or execute in production without a guard.
- `env.config.ts` and `server-env.ts` parsed `JWT_ACCESS_TTL` differently (`900s` silent fallback on web), and `AllExceptionsFilter` risked logging raw exception messages/URLs/tokens.

### Hardening & Corrections Implemented
- **CORS Removal & BFF Isolation (`apps/api/src/main.ts`, `apps/api/test/helpers/create-test-app.ts`):** Removed `app.enableCors(...)` and `CORS_ORIGIN`, disabled `x-powered-by`, and blocked browser cross-origin API calls so JWTs stay confined behind Next.js BFF route handlers.
- **Test DB Safety Guardrails (`apps/api/test/helpers/test-db.ts`):** Enforced `_test` DB name suffix, blocked `NODE_ENV=production` and production-like hosts/DB keywords, added derived `_test` fallback when `TEST_DATABASE_URL` is unset, and verified live `SELECT current_database()` immediately before `TRUNCATE`.
- **Job Concurrency & Completed-Job Policy (`apps/api/src/jobs/*`, `apps/web/src/components/JobForm.tsx`):** Added `SELECT ... FOR UPDATE` row-level locking inside `prisma.$transaction({ timeout: 10000 })` on `update`/`archive`/`restore`, added optional `expectedUpdatedAt` optimistic concurrency validation (`409 Conflict`), and permitted descriptive corrections on non-archived `COMPLETED` jobs (`200`) while rejecting schedule edits (`409`) and execution fields (`400`), with matching UI support on `/jobs/[id]/edit`.
- **PostgreSQL + BFF Login Rate Limiting (`20261201020000_add_login_rate_limits`, `LoginRateLimitService`, `LoginRateLimitGuard`, `rate-limit-bff.ts`, `lib/bff.ts`):** Replaced `@nestjs/throttler` with atomic PostgreSQL `login_rate_limits` (`5/min` per HMAC-hashed IP and account email), signed BFF-to-API client IP headers (`BFF_CLIENT_IP_SECRET`), ignored forged `X-Forwarded-For`, and added a per-instance BFF pre-check.
- **Non-Destructive Production-Guarded Seed (`apps/api/prisma/seed.ts`):** Blocked seeding in `NODE_ENV=production` unless `ALLOW_PRODUCTION_SEED=true`, preserved inactive accounts without reactivating them, left existing active users/passwords untouched, errored on role conflicts, and omitted passwords from output.
- **Standardised Env Validation & Sanitised Error Logging (`env.config.ts`, `server-env.ts`, `AllExceptionsFilter`):** Enforced strict `JWT_ACCESS_TTL` parsing, non-loopback `production` HTTPS + pathless origin checks, `x-request-id` correlation headers, and sanitised JSON error logs (redacting URLs/secrets and withholding stacks in production).

### Features Tested
- **Jest Unit & PostgreSQL Integration/Concurrency Suite (`pnpm test`):** 6 suites, 38 tests passed (`env.config.spec.ts`, `all-exceptions.filter.spec.ts`, `test-db-safety.spec.ts`, `seed-safety.e2e-spec.ts`, `auth-rbac-jobs.e2e-spec.ts`, `session2-hardening.e2e-spec.ts`) covering CORS omission, `LoginRateLimitGuard` / cross-instance PostgreSQL throttling, `FOR UPDATE` serialization, `expectedUpdatedAt` conflicts, `COMPLETED` job edits, seed guardrails, test-DB guardrails, and sanitised error logging.
- **Live Next.js BFF + NestJS Runtime (`next start` + `apps/api/dist/main.js` against `field_service_dispatch_test`):** Verified zero `Access-Control-Allow-Origin` headers on `OPTIONS`/`GET`, unauthenticated `/jobs` redirect (`307 -> /login`), `/api/unknown` `404`, cross-origin `POST`/`PATCH` CSRF rejection (`403`), `HttpOnly`/`SameSite=Lax`/`Path=/`/`Secure` cookie without `accessToken` in JSON (`no-store`), `COMPLETED` job descriptive `PATCH` (`200`) and schedule `PATCH` (`409`), logout (`204`), and forged `X-Forwarded-For` `429` throttling with `Retry-After`.
- **Workspace & DB Checks:** `pnpm prisma:validate`, `pnpm prisma:deploy`, `pnpm prisma:generate`, `prisma migrate diff` (empty), `pnpm prisma:seed` (idempotent twice), `pnpm typecheck`, `pnpm lint`, and `pnpm build` all passed cleanly.

### Remaining Limitations
- **`apps/web` unit test runner:** Frontend BFF helpers (`server-env.ts`, `rate-limit-bff.ts`, `bff.ts`) do not have a standalone frontend unit test runner; BFF validation, cookies, CSRF, completed-job patching, and rate limiting were verified via `tsc --noEmit`, `eslint .`, `next build`, and live Node HTTP requests against `next start`, without an automated headless browser (Playwright/Chromium) UI run in Session 2.1.
- **Stateless JWT revocation:** Short-lived JWTs (`15m` default) validate `user.isActive` against PostgreSQL per request, but explicit per-token revocation on logout (`POST /auth/logout` clears the browser cookie only) remains unimplemented.
- **BFF IP limiter scope:** `rate-limit-bff.ts` is per-instance in memory; durable cross-instance throttling lives in PostgreSQL `login_rate_limits` on the NestJS API, and Vercel->Render client-IP accuracy relies on `TRUST_PROXY_HOPS` / platform headers + `BFF_CLIENT_IP_SECRET` in deployed hosting.
- **Session 3–6 scope:** Technician scheduling, 10-step assignment locking, status lifecycle transitions, parts recording, timeline UI, dashboard metrics, bulk assign, CSV export, and late alerts remain deferred to Sessions 3–6.

---

## 6. Session 2.2: Final Configuration Hardening, Database Safety & Deployment Readiness

### Estimated vs. Actual Time
- **Session 2.2 estimated time:** ~1.5 hours
- **Session 2.2 actual time spent:** ~25 minutes

### Remaining Issues Closed
- `ALLOW_REMOTE_TEST_DB=true` previously permitted remote `_test` databases without an exact hostname allowlist, automated tests ran using the privileged `dispatch` superuser/owner role (`CREATE DATABASE` inside Jest hooks), and `truncateAllTables()` checked `current_database()` without checking role privileges or recovery status.
- Express proxy trust in NestJS was undocumented (`TRUST_PROXY_HOPS` unimplemented in `env.config.ts`/`main.ts`), `rate-limit-bff.ts` used undocumented `TRUST_PROXY=true` with left-most IP selection, and `BFF_CLIENT_IP_SECRET` was optional in production.
- `env.config.ts` and `server-env.ts` fell back to `http://localhost:3000`, `15m`, and `Asia/Kolkata` in `NODE_ENV=production` when env vars were omitted, and `LoginRateLimitService` reused `JWT_ACCESS_SECRET` for key hashing.

### Corrections Implemented
- **Test DB Isolation & Least-Privilege Role (`apps/api/test/helpers/test-db.ts`, `apps/api/prisma/provision-local-test-db.ts`):** Added `ALLOW_REMOTE_TEST_DB=true` + exact `TEST_DATABASE_ALLOWED_HOSTS` matching (no wildcards, no prod host patterns, no automatic remote derivation), removed automatic privileged DB creation from Jest hooks, and added `queryAndVerifyLiveTestDatabaseIdentity` (`current_database()`, `current_user`, `inet_server_addr()`, `inet_server_port()`, `pg_is_in_recovery()`, `!rolsuper`, `!rolcreatedb`, `!rolcreaterole`) prior to preparation and `TRUNCATE`. Provisioned local `dispatch_test` role isolated from `field_service_dispatch`.
- **Trusted Proxy Contract (`apps/api/src/common/config/proxy-trust.ts`, `main.ts`, `create-test-app.ts`, `rate-limit-bff.ts`):** Added validated `TRUST_PROXY_HOPS` (`0..10`, `0` default) and `TRUST_PROXY_CIDRS` (`net.BlockList` + `::ffff:` IPv4 normalization; mutually exclusive; never `trust proxy: true`), replaced `TRUST_PROXY=true` with `VERCEL=1` edge header handling and right-to-left `TRUST_PROXY_HOPS` parsing, and strengthened hex `timingSafeEqual` verification in `LoginRateLimitGuard`.
- **Fail-Closed Production Env & Key Separation (`env.config.ts`, `server-env.ts`, `login-rate-limit.service.ts`, `login/route.ts`, `.env.example`):** Made `APP_ORIGIN`, `BACKEND_API_URL` (BFF), `JWT_ACCESS_TTL`, `APP_TIMEZONE`, `BFF_CLIENT_IP_SECRET`, and dedicated `LOGIN_RATE_LIMIT_HMAC_SECRET` mandatory and strictly validated in `production` (no localhost/dev fallback; distinct >= 32-char secrets; `ALLOW_LOOPBACK_HTTP_IN_PRODUCTION=true` gate for local `next start`).

### Tests Executed
- **Unit & Parity Suites:** `env.config.spec.ts`, `all-exceptions.filter.spec.ts`, `test-db-safety.spec.ts`, and new `web-bff-security.spec.ts` (API/BFF TTL & origin parity, IPv6 loopback URLs, fail-closed prod secrets, proxy trust bounds, remote host allowlist, superuser/`CREATEDB`/`CREATEROLE` rejection, managed-pooler metadata acceptance, right-to-left BFF IP resolution).
- **PostgreSQL Integration & Proxy E2E (`pnpm test` — 7 suites, 53 tests passed):** Verified `session2-hardening.e2e-spec.ts` (including dedicated HMAC key hashes, expired/invalid BFF signature rejection, live Express `TRUST_PROXY_HOPS=1` & `TRUST_PROXY_CIDRS` enforcement via `createTestApp`, and live PostgreSQL `dispatch_test` non-superuser identity), `auth-rbac-jobs.e2e-spec.ts`, and `seed-safety.e2e-spec.ts`.
- **Live Runtime & Tooling:** `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, live `dist/main.js` production missing-secret startup refusal checks, live `dispatch_test` dev-DB block verification, live `next start` + `dist/main.js` HTTP/BFF checks, and `pnpm prisma:seed` all passed.

### Actual Deployment Limitations & Final Status
- **Cloud-provider verification boundary:** Vercel (`VERCEL=1`, `x-vercel-forwarded-for`) and Render reverse-proxy behavior were grounded against official provider documentation and verified locally via unit/E2E proxy simulations, **not** against live deployed Vercel/Render services in Session 2.2; actual `TRUST_PROXY_HOPS` / `TRUST_PROXY_CIDRS` must match the target deployment topology.
- **No automated Chromium DOM runner:** Interactive frontend form rendering was verified through TypeScript/ESLint/`next build` and live HTTP/SSR requests rather than Playwright/Puppeteer.
- **Final Status:** Complete (`PASS` locally; ready for Session 3 technician scheduling engine).

---

## 7. Session 3: Technician Assignment & Scheduling Engine

### Estimated vs. Actual Time
- **Session 3 estimated time:** ~3 hours
- **Session 3 actual time spent:** ~45 minutes

### Features Implemented
- **Shared Scheduling & Locking Engine (`apps/api/src/scheduling/scheduling.service.ts`, `scheduling.module.ts`):**
  - Implemented the 10-step `prisma.$transaction` (`READ COMMITTED`, `10_000 ms` timeout) protocol locking target `jobs` rows first and affected `users` rows second, each in ascending lexicographical UUID order (`ORDER BY "id" ASC FOR UPDATE`).
  - Implemented half-open `[start, end)` UTC overlap validation (`existingStart < candidateEnd AND existingEnd > candidateStart`) excluding `archived_at IS NOT NULL`, `status = 'COMPLETED'`, and the target job itself, using explicit UTC ISO `::timestamptz` casts.
  - Built structured `409 Conflict` payloads (`code: 'SCHEDULING_CONFLICT'`, `message`, `conflict`, `conflicts`) identifying technician name, conflicting job ID, customer name, scheduled window in `APP_TIMEZONE`, and duration.
- **Technician Assignment & Roster APIs (`apps/api/src/assignments/*`, `apps/api/src/users/technicians.controller.ts`, `apps/api/src/jobs/*`):**
  - `POST /jobs/:jobId/assignments` (`DISPATCHER` only; `201 Created`): validates job state, technician existence (`404`), `role === TECHNICIAN` (`400`), `isActive === true` (`409`), duplicate active assignment (`409`), and schedule overlap (`409`); transitions `UNASSIGNED -> ASSIGNED` on first assignment without bumping `scheduleVersion`; writes `TECHNICIAN_ASSIGNED` event.
  - `DELETE /jobs/:jobId/assignments/:assignmentId` (`DISPATCHER` only; `200 OK`): soft-unassigns (`unassignedById`, `unassignedAt` from PostgreSQL `clock_timestamp()` clamped `>= assignedAt`), reverts `ASSIGNED -> UNASSIGNED` on last-technician removal, rejects last-technician removal on `EN_ROUTE`/`ON_SITE` (`409`) per Decision 14, and writes `TECHNICIAN_UNASSIGNED` event.
  - `PATCH /jobs/:jobId/assignments/:assignmentId` (`DISPATCHER` only; `200 OK`): atomically soft-unassigns old assignment and inserts new active assignment in one transaction, preserving job status and writing both `TECHNICIAN_UNASSIGNED` and `TECHNICIAN_ASSIGNED` events.
  - `GET /technicians` (`DISPATCHER` only): returns active `TECHNICIAN` users ordered by `(name ASC, id ASC)` without sensitive fields.
  - `GET /jobs/my` (`TECHNICIAN` only): returns paginated active, non-archived jobs assigned to the authenticated technician while keeping Session 2 `GET /jobs` scoping intact.
  - Extended `AssignedTechnicianSummary` in `JobResponseDto` (`job-response.mapper.ts`) with `assignmentId`.
- **Schedule-Update & Restore Integration (`apps/api/src/jobs/jobs.service.ts`):**
  - Integrated technician `FOR UPDATE` locking and overlap checks into `JobsService.update()` whenever `scheduledStartAt` or `estimatedDurationMinutes` changes on an assigned job (skipping technician locks on descriptive-only or unassigned edits) and into `JobsService.restore()` when restoring non-completed assigned jobs.
- **Next.js BFF & UI (`apps/web/src/`):**
  - Added explicit BFF routes: `/api/technicians` (`GET`), `/api/my-jobs` (`GET`), `/api/jobs/[id]/assignments` (`POST`), `/api/jobs/[id]/assignments/[assignmentId]` (`PATCH`, `DELETE`), updating `forwardJsonToBackend` to support `DELETE`.
  - Built `AssignmentModal` (searchable active technician selector, active chips, inline confirmation for remove/atomic replace, no-reload state sync), `ConflictAlert` (structured `409` conflict details + conflicting job link + refresh trigger, reused in `JobForm`), `JobDetailClient`, `MyJobsClient` (`/my-jobs`), `/technicians`, and role-aware `AppShell` / `/dashboard` navigation.

### Tests Executed
- **Unit & Integration/Concurrency Test Suite (`pnpm test` — 9 suites, 71 tests passing against isolated `field_service_dispatch_test` DB with least-privilege `dispatch_test` role):**
  - `scheduling.service.spec.ts` (3 tests): UUID normalization/sorting, half-open overlap boundaries, structured `409` conflict formatting.
  - `assignments-scheduling.e2e-spec.ts` (15 tests across two independent NestJS app instances): active technicians endpoint, `/jobs/my` scoping, assignment APIs & rollbacks, unassignment & Decision 14 policy & rollback, atomic reassignment & rollback, full overlap boundary matrix + `JobsService.update()` + `restore()` checks, and genuine `Promise.all()` multi-instance concurrency tests A–G.
  - All 7 Session 1–2.2 test suites (`env.config.spec.ts`, `all-exceptions.filter.spec.ts`, `test-db-safety.spec.ts`, `web-bff-security.spec.ts`, `seed-safety.e2e-spec.ts`, `auth-rbac-jobs.e2e-spec.ts`, `session2-hardening.e2e-spec.ts`) continued passing (53 tests).
- **Tooling, Builds & Live Runtime Checks:**
  - `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` (`nest build` + `next build`) all passed.
  - Live `next start` + `apps/api/dist/main.js` HTTP verification (`verify-live-bff.mjs` + SSR HTML checks against `field_service_dispatch_test`) verified BFF CSRF rejection (`403`), `HttpOnly` cookie auth, `/api/technicians`, `/api/jobs/[id]/assignments` (`201`/`409`/`PATCH`/`DELETE`), `/api/my-jobs`, technician `403`/`404` isolation, and SSR `/technicians`, `/my-jobs`, `/jobs/[id]`, `/dashboard`.
  - Interactive Chrome DevTools browser run was attempted via the `browser` subagent but blocked by the host environment lacking an active Chrome remote debugging `DevToolsActivePort`.

### Unexpected Problems
- Spreading Prisma's interactive transaction client `tx` (`{ ...tx }`) in Jest rollback spies stripped non-enumerable Proxy traps such as `$queryRaw`, throwing `tx.$queryRaw is not a function`; fixed by wrapping `tx` in `new Proxy(...)`.
- Keeping Session 2's technician `GET /jobs` contract (which includes archived assigned jobs per `auth-rbac-jobs.e2e-spec.ts`) intact while providing active non-archived pagination on `/my-jobs` required adding the narrowly scoped `GET /jobs/my` + `/api/my-jobs` path rather than altering `GET /jobs`.
- Guarded against Node-vs-PostgreSQL clock skew on `chk_job_assignments_chronology` by sampling `clock_timestamp()` in PostgreSQL and clamping `unassignedAt >= assignedAt`.

### Deferred to Later Sessions
- **Session 4:** Job lifecycle transitions (`EN_ROUTE`, `ON_SITE`, `COMPLETED`), parts usage recording (`PartUsage`), completion-note & parts gate, notes and complete timeline UI viewer.
- **Session 5:** Search/filter/sort controls on `/jobs`, bulk assignment, daily CSV dispatch export, dashboard KPIs/14-day chart, and running-late alerts/dismissal UI.
- **Session 6:** Full demo dataset seeding, cloud deployment verification (Vercel, Render, managed PostgreSQL), and final submission wrap-up.


---

## 8. Session 3.1: Final Audit, Deterministic Event Ordering & Frontend Verification

### Estimated vs. Actual Time
- **Session 3.1 estimated time:** ~1.5 hours
- **Session 3.1 actual time spent:** ~15 minutes

### Corrections & Features Implemented
- **Deterministic Per-Job Event Sequence Schema & Migration ([`20261201030000_add_job_event_sequence`](../apps/api/prisma/migrations/20261201030000_add_job_event_sequence/migration.sql)):**
  - Added `jobs.last_event_sequence` (`INTEGER NOT NULL DEFAULT 0`, `chk_jobs_nonnegative_last_event_sequence`) and `job_events.event_sequence` (`INTEGER NOT NULL`, `chk_job_events_positive_sequence`, unique index `uq_job_events_job_sequence` on `(job_id, event_sequence)`).
  - Temporarily disabled user trigger `trg_job_events_append_only` inside the migration transaction to backfill existing events per job via `ROW_NUMBER() OVER (PARTITION BY "job_id" ORDER BY "created_at" ASC, "id" ASC)`, updated `jobs.last_event_sequence` to each job's `MAX("event_sequence")` (or `0`), and immediately re-enabled `trg_job_events_append_only`.
- **Centralized Event Writer (`apps/api/src/events/job-event.service.ts`, `events.module.ts`):**
  - Created `JobEventService.recordEvent(tx, ...)` performing atomic `UPDATE "jobs" SET "last_event_sequence" = "last_event_sequence" + 1 WHERE "id" = $1::uuid RETURNING "last_event_sequence"` inside the caller's transaction and inserting `JobEvent` with the allocated `eventSequence`.
  - Migrated all seven existing event-producing paths (`JobsService.create`, `update`, `archive`, `restore`, and `AssignmentsService.assign`, `unassign`, `reassign`) to `JobEventService`, guaranteeing `TECHNICIAN_UNASSIGNED` precedes `TECHNICIAN_ASSIGNED` with consecutive sequence numbers during atomic reassignment.
- **Technician Directory Terminology (`apps/web/src/app/(app)/technicians/page.tsx`, `AssignmentModal.tsx`):**
  - Changed the misleading `Availability Status` column heading on `/technicians` to `Account Status` (retaining `Active` account eligibility badges) and clarified wording in `AssignmentModal.tsx` and `/technicians` so account status is never conflated with real-time schedule availability.
- **Automated Chromium Browser Verification (`apps/web/playwright.config.ts`, `apps/web/e2e/session3-browser.spec.ts`):**
  - Added `@playwright/test@1.65.1` and separate `pnpm --filter web test:e2e` script (leaving backend `pnpm test` independent of Chromium) executing end-to-end flows in headless Chromium against live `next start`, `apps/api/dist/main.js`, and isolated `field_service_dispatch_test` PostgreSQL.

### Tests Executed
- **Backend Jest Suite (`pnpm test` — 10 suites, 77 tests passing against `field_service_dispatch_test` with least-privilege `dispatch_test`):**
  - Added [`job-event-sequence.e2e-spec.ts`](../apps/api/test/job-event-sequence.e2e-spec.ts) (6 tests): sequential allocation `1..6`, atomic reassignment ordering (`TECHNICIAN_UNASSIGNED` before `TECHNICIAN_ASSIGNED`), multi-event single-transaction allocation including identical `CURRENT_TIMESTAMP` rows, multi-instance concurrent allocation without duplicates or gaps (`1..10`), transaction rollback verifying `last_event_sequence` rollback without sequence gaps, and live migration/unique-index/backfill/append-only trigger checks.
  - All 9 prior Session 1–3 suites (71 tests) continued passing.
- **Playwright Headless Chromium Browser Suite (`pnpm --filter web test:e2e` — 1 passed in `18.8s`):**
  - Verified Dispatcher login, `/technicians` (`Account Status` heading, active accounts only), `/jobs/[id]` assignment modal load/assign/atomic `PATCH` replace/remove + no-reload updates, absence of assignment controls on completed/archived jobs, real PostgreSQL `409` scheduling conflict alert + conflicting job link + `Refresh job` button, Technician `/my-jobs` isolation, read-only detail view, `/jobs` and `/technicians` redirects, `404` unassigned concealment, `403` BFF enforcement, and empty `/my-jobs` state.
- **Tooling & Build Checks:** `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `prisma migrate diff` (`No difference detected`), `pnpm typecheck`, `pnpm lint`, and `pnpm build` all passed cleanly.

### Remaining Limitations
- Cloud deployment environments (Vercel, Render, managed PostgreSQL) were not exercised in this local pass.
- Sessions 4–6 features remain deferred.


---

## 9. Session 3.2: Fix Migration Atomicity

### Estimated vs. Actual Time
- **Session 3.2 estimated time:** ~0.5 hours
- **Session 3.2 actual time spent:** ~10 minutes

### Corrections & Hardening Implemented
- **Migration History & Table-Count Inspection:** Verified `.env` (`DATABASE_URL` pointing to `localhost:5433/field_service_dispatch`, `TEST_DATABASE_URL` pointing to `localhost:5433/field_service_dispatch_test`, zero staging/production databases configured) and inspected row counts across every table in `field_service_dispatch` (`_prisma_migrations: 4`, `users: 2` containing only the deterministic `seed.ts` demo accounts `dispatcher@dispatch.local` and `technician@dispatch.local`, and `0` rows across `jobs`, `job_assignments`, `job_events`, `part_usages`, `late_alert_dismissals`, and `login_rate_limits`). Confirmed `field_service_dispatch` was disposable, amended [`20261201030000_add_job_event_sequence`](../apps/api/prisma/migrations/20261201030000_add_job_event_sequence/migration.sql) locally, recreated `field_service_dispatch_test` from pre-Session-3.1 schema, and recreated `field_service_dispatch` cleanly from committed migration history via `prisma migrate reset --force --skip-seed` (zero manual edits to `_prisma_migrations`) followed by `pnpm prisma:seed`.
- **Explicit PostgreSQL Transaction Boundaries (`migration.sql`):** Wrapped all operations—column additions, `ALTER TABLE "job_events" DISABLE TRIGGER "trg_job_events_append_only"`, backfill `UPDATE`, `ALTER TABLE "job_events" ENABLE TRIGGER "trg_job_events_append_only"`, parent `jobs.last_event_sequence` synchronization, `NOT NULL` / `CHECK` constraints, and `CREATE UNIQUE INDEX "uq_job_events_job_sequence"`—inside explicit PostgreSQL `BEGIN;` and `COMMIT;` boundaries.
- **Automated Migration Atomicity & Failure-Path Rollback Test (`apps/api/test/job-event-sequence.e2e-spec.ts`):** Added test `4.7 Migration atomicity & failure-path rollback` verifying explicit `BEGIN;`/`COMMIT;` structure in the real `migration.sql` file, simulating an exception right after `DISABLE TRIGGER "trg_job_events_append_only"` inside an isolated temporary schema on `field_service_dispatch_test` to prove full rollback (trigger stays enabled `'O'`, zero partial columns/index, `UPDATE` blocked), and asserting clean backfill + counter sync + re-enabled trigger on success.

### Tests Executed
- **Fresh Pre-Session-3.1 Database & Failure-Path Rollback Verification (isolated `field_service_dispatch_test` with `dispatch_test`):**
  - Applied pre-Session-3.1 migrations (`0`–`2`) with seeded timestamp-tie events, verified `ON_ERROR_STOP=1` failure right after `DISABLE TRIGGER` leaves `trg_job_events_append_only` enabled and zero schema mutations applied, then ran `prisma migrate deploy` and `prisma migrate diff` (`No difference detected`).
- **Dev Database Clean Reset & Sync (`field_service_dispatch`):** Verified `prisma migrate reset --force --skip-seed`, `pnpm prisma:seed`, `prisma migrate status` (`Database schema is up to date!`), `prisma migrate deploy` (`No pending migrations to apply.`), `prisma migrate diff` (`No difference detected.`), `prisma migrate dev` (`Already in sync`), and matching `_prisma_migrations` checksum (`62fbdd328ef3...`) across dev and test DBs.
- **Full Regression Pipeline (local):** `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (`10 suites, 78 tests` passing), and headless Chromium `pnpm --filter web test:e2e` (`1 passed`).

### Remaining Limitations
- No `.github` CI workflow exists in this repository yet, so all verification evidence remains local.
- Cloud deployment environments (Vercel, Render, managed PostgreSQL) remain deferred to Session 6.

---

## 10. Session 4: Job Lifecycle, Parts Used, Notes & Immutable Timeline

### Estimated vs. Actual Time
- **Session 4 estimated time:** ~3 hours
- **Session 4 actual time spent:** ~1 hour

### Features Implemented
- **Job Lifecycle State Machine (`apps/api/src/jobs/*`, `job-access.helper.ts`):**
  - Added `PATCH /jobs/:id/status` (`TECHNICIAN`-only) enforcing strictly forward-only transitions (`ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), rejecting skipped, backward, same-state, `UNASSIGNED`, archived, and terminal `COMPLETED` mutations (`409 Conflict`), concealing unassigned jobs (`404`), and requiring exact `expectedUpdatedAt` (`409 Conflict` if stale).
  - Completion (`ON_SITE -> COMPLETED`) acquires the `jobs` row lock first, locks all actively assigned technician `users` rows in sorted UUID order (`SchedulingService.lockTechnicianRowsForUpdate`), re-reads active assignments, enforces non-empty trimmed `completionNote` (`1..4000` chars) and `>= 1` persisted `PartUsage` row, stamps `completedAt` via PostgreSQL `clock_timestamp()`, and emits `JOB_COMPLETED` via `JobEventService` (while `EN_ROUTE` / `ON_SITE` emit `STATUS_CHANGED`).
- **Parts-Used Recording (`apps/api/src/parts/*`):**
  - Added `POST /jobs/:jobId/parts` (`TECHNICIAN`-only, actively assigned on `ASSIGNED`/`EN_ROUTE`/`ON_SITE` non-archived jobs) and `GET /jobs/:jobId/parts` (dispatchers + actively assigned technicians, deterministic `createdAt ASC, id ASC` bounded pagination).
  - Validated positive `DECIMAL(10,2)` quantities (`0.01..99999999.99`, max 2 fractional digits) via `Prisma.Decimal` without binary floats and atomically recorded `PartUsage` + `PART_RECORDED` (`partUsageId`, `partName`, canonical `quantity`) via `JobEventService`.
- **Immutable Notes & Timeline (`apps/api/src/events/*`):**
  - Added `POST /jobs/:jobId/notes` (dispatchers on any non-archived job; actively assigned technicians on non-archived assigned jobs; permitted on completed non-archived jobs without altering terminal status) appending `NOTE_ADDED` events via `JobEventService`.
  - Added `GET /jobs/:jobId/events` combining all Session 2–4 events with bounded pagination (`pageSize` default `25`, max `100`, optional `eventType` filter), `404` technician concealment, safe actor DTOs (`id`, `name`), and authoritative `eventSequence DESC` ordering.
- **Next.js BFF & Frontend Execution Workflow (`apps/web/src/`):**
  - Added explicit same-origin BFF routes `/api/jobs/[id]/status` (`PATCH`), `/api/jobs/[id]/parts` (`GET`, `POST`), `/api/jobs/[id]/notes` (`POST`), and `/api/jobs/[id]/events` (`GET`) with CSRF `Origin`/`Referer` checks, UUID validation, and `no-store` responses.
  - Built `JobLifecyclePanel`, `JobPartsPanel`, `JobNotesPanel`, and `JobTimelinePanel` inside `JobDetailClient`, preserving dispatcher read-only restriction on lifecycle/parts controls, `409` conflict refresh, decimal-safe inputs, escaped note text, human-readable timeline descriptions with `"Load older events"`, and no-reload updates; updated `AppShell` and `/dashboard`.

### Tests Executed
- **Backend Jest Suite (`pnpm test` — 11 suites, 88 tests passing against isolated `field_service_dispatch_test` with least-privilege `dispatch_test`):**
  - Added `apps/api/test/session4-lifecycle-parts-events.e2e-spec.ts` (10 integration & multi-instance concurrency tests covering Sections 11.A–E: full lifecycle state machine, invalid/skipped/backward/same-state/archived/completed/`UNASSIGNED` transitions, RBAC/`404` concealment/forged fields/`expectedUpdatedAt`, completion gate + rollback + availability release, `DECIMAL(10,2)` boundary & malformed quantity validation + rollback, notes permissions & completed supplemental notes, `eventSequence DESC` timeline ordering across identical timestamps & pagination, and multi-instance `Promise.all()` races including uncommitted-part rollback serialization and completion-vs-assignment coordination).
  - All 10 Session 1–3.2 suites (78 tests) continued passing.
- **Playwright Headless Chromium Suite (`pnpm --filter web test:e2e` — 2 passed against live `next start`, `apps/api/dist/main.js`, and isolated `field_service_dispatch_test`):**
  - Verified both `session3-browser.spec.ts` and new `session4-browser.spec.ts` (dispatcher inspection + note creation + XSS escaping + timeline pagination + absence of tech controls, technician `/my-jobs` -> `Start Travel` -> `Mark On Site` -> 0-part completion `409` rejection -> decimal-safe part recording -> note -> completion without full-page reload, `409` stale `expectedUpdatedAt` conflict refresh, archived/completed control removal, post-unassignment `404` concealment, and BFF CSRF `403` / method `405` enforcement).

### Remaining Limitations
- See Session 4.1 below regarding CI addition; Session 5–6 features (dashboard KPIs/14-day chart, bulk assignment, search/filter/sort, daily CSV export, running-late alerts, and cloud deployment verification) remain deferred to Sessions 5–6.

---

## 11. Session 4.1: Final Hardening & Closure

### Estimated vs. Actual Time
- **Session 4.1 estimated time:** ~1.5 hours
- **Session 4.1 actual time spent:** 25 minutes

### Features Implemented
- **Event-Type Metadata Allowlist (`apps/api/src/events/event-metadata.sanitizer.ts`, `job-event.service.ts`):**
  - Replaced generic `metadata` object forwarding in `JobEventService` response mapping with `sanitizeEventMetadata`, applying explicit per-`JobEventType` allowlists and strict primitive/nested validation (including `JOB_UPDATED.changes` old/new pairs) while stripping unknown top-level and nested keys without breaking append-only DB history.
- **Complete Parts & Notes Pagination (`apps/api/src/parts/parts.service.ts`, `JobPartsPanel.tsx`, `JobNotesPanel.tsx`, `JobDetailClient.tsx`):**
  - Ordered `GET /jobs/:jobId/parts` newest-first (`createdAt DESC, id DESC`) so newly recorded entries appear on Page 1 alongside bounded pagination (`pageSize=25`).
  - Added full pagination state (`page`, `total`, `totalPages`), `Showing X of Y` counters, `"Load older parts"` / `"Load older notes"` controls, duplicate-free merges sorted chronologically for reading, loading/error/retry/empty states, and no-reload Page 1 refresh on submission.
- **GitHub Actions CI Workflow (`.github/workflows/ci.yml`):**
  - Added CI for `push` to `main` and `pull_request` using Node.js 22, pnpm `10.6.5`, ephemeral `postgres:17-alpine` service container, dynamically generated random non-production test secrets, `provision-local-test-db.ts` least-privilege `_test` provisioning, Prisma validate/generate/deploy/status, typecheck, lint, production build, backend Jest suite, and Playwright Chromium (`--with-deps`) E2E suite.

### Tests Executed
- **Backend Jest Suite (`pnpm test` — 12 suites, 94 tests passing):** Added unit tests (`event-metadata.sanitizer.spec.ts`) plus PostgreSQL E2E tests (`session4-lifecycle-parts-events.e2e-spec.ts`) covering injected top-level/nested metadata stripping and >100 parts/notes (`105` each) across 5 pages without skips or duplicates.
- **Playwright Chromium Suite (`pnpm --filter web test:e2e` — 3 passed):** Verified >100 parts/notes pagination (`105` seeded -> incremental load -> error/retry recovery -> `Part 106` / `Note 106` reset to `Showing 25 of 106` without reload) alongside Session 3 and Session 4 core workflows.

### Remaining Limitations
- Cloud deployment environments (Vercel, Render, managed PostgreSQL) remain deferred to Session 6.

---

## 12. Session 5: Dashboard, Search/Filter/Sort, Bulk Assignment, CSV Export & Late Alerts

### Estimated vs. Actual Time
- **Session 5 estimated time:** ~3 hours
- **Session 5 actual time spent:** ~1 hour

### Features Implemented
- **Server-Side Search, Filtering & Sorting (`apps/api/src/common/utils/timezone.util.ts`, `apps/api/src/jobs/*`):**
  - Extended `ListJobsQueryDto` and `JobsService.list()` with trimmed/bounded case-insensitive search (`customerName`, `siteAddress`, `workDescription`) + exact UUID lookup, `status`, `priority`, active-assignment `technicianId` (`unassignedAt: null`), DST-safe `APP_TIMEZONE` half-open UTC date ranges (`scheduledDateFrom`, `scheduledDateTo`), and allowlisted deterministic sorting (`scheduledStartAt`, `customerName`, `createdAt`, `updatedAt` with `id ASC` tie-breakers) while enforcing technician `400` (`technicianId`) and `403` (`includeArchived`) boundaries.
- **Dispatcher Dashboard Analytics (`apps/api/src/dashboard/*`):**
  - Added `DISPATCHER`-only `GET /dashboard/summary` returning explicit KPIs (`activeJobs`, `unassignedJobs`, `inProgressJobs`, `completedToday`, `lateJobs`), 5-status non-archived `statusBreakdown`, `LEFT JOIN` active `technicianWorkload` (including zero-job technicians, counting multi-tech jobs once per technician, excluding completed/archived jobs and emails/hashes), and 14 chronological `APP_TIMEZONE` completion buckets grouped in PostgreSQL by `completed_at`.
- **Partial-Success Bulk Technician Assignment (`apps/api/src/assignments/*`):**
  - Added `DISPATCHER`-only `POST /jobs/bulk-assign` (`BulkAssignmentsController`, `BulkAssignJobsDto`, `AssignmentsService.bulkAssign`) validating 1–50 unique UUIDs and target active technician eligibility before executing `AssignmentsService.assign()` sequentially per job in request order, returning per-job outcomes (`SCHEDULE_CONFLICT`, `ALREADY_ASSIGNED`, `JOB_ARCHIVED`, `JOB_COMPLETED`, `JOB_NOT_FOUND`, etc.) without rolling back prior successes while propagating unexpected infrastructure errors.
- **Daily Dispatch CSV Export (`apps/api/src/reports/*`):**
  - Added `DISPATCHER`-only `GET /reports/daily-dispatch.csv` (`ReportsController`, `ReportsService`, `csv.util.ts`) querying non-archived jobs (including `COMPLETED` jobs) in `[date 00:00, nextDate 00:00)` (`APP_TIMEZONE`, defaulting to DB clock today), serializing 10 RFC 4180 UTF-8 columns (`\r\n`, quote escaping) with spreadsheet formula-injection protection on text columns without corrupting numeric duration, and setting `Content-Disposition: attachment` + `Cache-Control: no-store`.
- **Running-Late Alerts & Versioned Dismissal (`apps/api/src/late-alerts/*`):**
  - Added `DISPATCHER`-only `GET /late-alerts` (most-overdue-first bounded pagination using derived `scheduled_start_at + estimated_duration_minutes` against PostgreSQL `clock_timestamp()`) and `POST /late-alerts/:jobId/dismiss` acquiring `SchedulingService.lockJobRowsForUpdate()`, verifying eligibility + exact `scheduleVersion` (`409 STALE_SCHEDULE_VERSION` on mismatch), and inserting `LateAlertDismissal` via `ON CONFLICT ("job_id", "schedule_version") DO NOTHING` with `clock_timestamp()` without mutating historical dismissals. Zero schema migrations were required.
- **Next.js BFF & Operations UI (`apps/web/src/`):**
  - Added explicit BFF routes `/api/dashboard/summary`, `/api/jobs/bulk-assign`, `/api/reports/daily-dispatch.csv` (raw bytes stream, `no-store`), `/api/late-alerts`, and `/api/late-alerts/[jobId]/dismiss`, plus allowlisted query forwarding on `/api/jobs`.
  - Built `DispatcherDashboardClient`, private `TechnicianDashboardClient` (`/dashboard`), upgraded `JobsListClient` (300 ms debounced search, filters, sorting, pagination, multi-page selection up to 50 eligible jobs, confirmation dialog, per-job outcomes, `DailyCsvExportControl`), `/bulk-dispatch`, `/alerts` (`LateAlertsClient` with stale `409` refresh), and activated `AppShell` navigation (`Bulk Dispatch`, `Alerts` with live count badge refreshing on mount, route changes, window focus/visibility, and dismissals).

### Tests Executed
- **Backend Jest Suite (`pnpm test` — 15 suites, 109 tests passing against isolated `field_service_dispatch_test` with least-privilege `dispatch_test`):**
  - Added `timezone.util.spec.ts` (4 unit tests), `csv.util.spec.ts` (2 unit tests), and `test/session5-operations.e2e-spec.ts` (9 integration & concurrency tests covering search/filter/sort combinations & date boundaries, dashboard KPIs/workload/14-day chart, bulk assignment partial success/multi-instance concurrency/rollback isolation, CSV RFC 4180 & formula-injection protection, and late-alert boundaries/ordering/versioned dismissal/concurrent dismissal/schedule bump re-alerting/completion & archival removal).
  - All 12 Session 1–4.1 suites (94 tests) continued passing.
- **Playwright Headless Chromium Suite (`pnpm --filter web test:e2e` — 4 passed in `48.4s` against live `next start`, `apps/api/dist/main.js`, and isolated `field_service_dispatch_test`):**
  - Verified all 3 prior Session 3–4 specs plus new `apps/web/e2e/session5-browser.spec.ts` covering Dispatcher dashboard KPIs/breakdowns/14-day chart/nav badge, search/filter/sort/pagination, ineligible completed/archived selection exclusion, bulk assign confirmation & partial-success results, `/bulk-dispatch`, real CSV download & formula protection, `/alerts` dismissal & stale-version `409` refresh, focus-triggered badge refresh, Technician private workspace isolation, `403` BFF enforcement, and cross-origin CSRF `403` rejection.
- **Tooling & Build Checks:** `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` (`nest build` + `next build`) all passed cleanly.

### Remaining Limitations
- Cloud deployment environments (Vercel, Render, managed PostgreSQL) and Session 6 seed/production verification remain deferred to Session 6.

---

## 13. Session 6: Final Demo Data, Deployment Readiness, Verification & Submission

### Estimated vs. Actual Time
- **Session 6 estimated time:** ~2.5 hours
- **Session 6 actual time spent:** 2 hours 50 minutes

### Scope & Work Completed
- **Phase 0 Audit & Hosting Port Resolution (`apps/api/src/common/config/env.config.ts`, `apps/api/src/main.ts`):**
  - Audited build/start commands, Node 22 / pnpm 10.6.5 compatibility, Prisma 6.19.3 migration history, BFF/API env validation, and `/health` (`SELECT 1` -> `200`/`503`).
  - Added `parseTcpPort()` and `resolveApiPort()` in `env.config.ts` preferring valid `PORT` over `API_PORT` (`3001` fallback) while failing closed on invalid port strings, and updated `main.ts` to bind `0.0.0.0` on the resolved `PORT`.
  - Added unit tests in `env.config.spec.ts` and `health.controller.spec.ts` (`200` connected vs `503` disconnected) plus live `dist/main.js` smoke checks (`PORT=3911`, `PORT=invalid`, unreachable DB `503`).
- **Phase 1 Demo Seed & Safeguards (`apps/api/prisma/seed.ts`, `apps/api/prisma/demo-dataset.ts`, `timezone.util.ts`):**
  - Added `localDateTimeToUtc()` to `timezone.util.ts` (zero hardcoded UTC offsets) and `SEED_TARGET_DATABASE` + live `SELECT current_database()` target verification + `_test`/loopback production rejection in `seed.ts`.
  - Built deterministic 37-job operational demo dataset across 1 dispatcher + 5+ technicians (`SEED_ADDITIONAL_TECHNICIANS`), covering 14-day completions with zero-value buckets, today's queue (`COMPLETED`, `ON_SITE`, `EN_ROUTE`, multi-tech `ASSIGNED`, bulk-eligible `UNASSIGNED`, realistic leading-hyphen CSV formula check), tomorrow/`Day+2` schedules including adjacent back-to-back windows and bulk-conflict probes, 4 visible running-late alerts + 1 suppressed v1 dismissal + 1 re-alerted v2 job, 2 archived jobs, reassignment/edit/note history, parts (`DECIMAL(10,2)`), and `Vikram Patel` with 0 active workload.
  - Added unit tests (`prisma/seed.spec.ts`, `timezone.util.spec.ts`) and PostgreSQL integration tests (`test/seed-safety.e2e-spec.ts`) covering safeguards, API endpoints, idempotency, user-record preservation, inactive-account protection, and mid-seed crash recovery, plus verified `ts-node prisma/seed.ts` twice against isolated `_test` PostgreSQL (`6` users, `37` jobs, `31` assignments, `21` parts, `153` events, `2` dismissals).
- **Phase 5 Deployment Automation & Runbook (`render.yaml`, `.github/workflows/migrate-production.yml`, `docs/deployment.md`, `.env.example`):**
  - Added Render Blueprint (`render.yaml`), manual `main`-only production Prisma migration workflow (`.github/workflows/migrate-production.yml`), and operational runbook (`docs/deployment.md`).
- **Documentation & Submission (`docs/architecture.md`, `docs/decisions.md`, `docs/plan.md`, `docs/ai-prompts.md`, `SUBMISSION.md`):**
  - Updated all architecture/decision/plan/AI-prompt records and prepared `SUBMISSION.md` honestly distinguishing local/CI verification from pending manual cloud provisioning.

### Actual Verification Performed (Local, CI & Live Cloud)
- `pnpm install --frozen-lockfile`, `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` (`nest build` + `next build`) all passed cleanly.
- `pnpm test` (17 suites, 120 tests) passed against isolated `field_service_dispatch_test` with least-privilege `dispatch_test`.
- `pnpm --filter web test:e2e` (4 Playwright Chromium browser specs) passed against live `next start` + `apps/api/dist/main.js` + `field_service_dispatch_test`.
- Live `dist/main.js` smoke check verified `PORT=3911` overrides `API_PORT=3001`, binds `0.0.0.0:3911`, rejects `PORT=invalid`, and returns `/health` `200` (DB up) / `503` (DB unreachable).
- **Hosted Provisioning, Migration, Seeding & Live HTTPS Smoke Verification (2026-12-01):**
  - Provisioned Neon PostgreSQL 17 (`neondb`, AWS `ap-southeast-1` direct endpoint), Render Free Web Service (`https://field-dispatch-service.onrender.com` in `singapore`), and Vercel Hobby deployment (`https://field-dispatch-service.vercel.app`) with `APP_ORIGIN` synced across Vercel and Render.
  - Verified all `4` Prisma migrations up to date via `prisma migrate status` and succeeded GitHub Actions `Migrate Production Database` (`46648259153`).
  - Seeded Neon `neondb` via `apps/api/prisma/seed.ts` (`NODE_ENV=production`, `ALLOW_PRODUCTION_SEED=true`, `SEED_TARGET_DATABASE=neondb`): Run 1 on `-pooler` created 6 users before failing on `Transaction API error: Transaction not found`; after switching to the direct endpoint, Run 2 recovered idempotently (`users=6` with `created=0, unchanged=6`, `jobs_created=37`, `assignments_created=31`, `parts_created=21`, `events_created=153`, `dismissals_created=2`).
  - Executed headless Playwright Chromium live verification against `https://field-dispatch-service.vercel.app` and `https://field-dispatch-service.onrender.com`: verified `/health` (`200`, `438–698ms` initial / `145–160ms` warm), Dispatcher login + `HttpOnly`/`Secure`/`SameSite=Lax`/`Path=/` cookie, KPIs/workload (`Vikram Patel: 0` active)/14-day trend, `/alerts` (4 active incl. re-alerted `v2`, dismissed `v1` suppressed), `/jobs` (35 non-archived vs 37 total, search/filter/sort), `409 SCHEDULING_CONFLICT` probe, parts/notes/6-event timeline & `job-37` reassignment events, CSV export (`no-store`, formula-hyphen neutralization), Technician RBAC isolation (`403`/`404`, Priya 7 jobs, Vikram 1 completed / 0 active), CSRF `403`, direct API `401` with no `Access-Control-Allow-Origin`/`x-powered-by`, `17` JS bundle URL hygiene checks, login rate limit (`429` + `Retry-After`), and zero console/page/5xx errors.

### Post-Deployment Credential Update & Time Summary (2026-12-01)
- **Phase time tracking completed:** Total tracked actual time across Sessions 1–6 equals **~10 hours 21 minutes** (`1h 54m` Session 1 + `~2h 02m` Sessions 2–2.2 + `~1h 10m` Sessions 3–3.2 + `~1h 25m` Sessions 4–4.1 + `~1h` Session 5 + `2h 50m` Session 6).
- **Neon PostgreSQL password rotated:** After initial Session 6 provisioning, the Neon database password was rotated in the Neon Console. A live HTTP probe of `https://field-dispatch-service.onrender.com/health` at `2026-12-01T18:07:30.304Z` returned `200 OK` (`{"status":"ok","database":"connected"}`), confirming Render `DATABASE_URL` connectivity (`https://field-dispatch-service.vercel.app/login` also returned `200 OK`). Confirm GitHub Environment `production` secret `PRODUCTION_DATABASE_URL` matches the rotated credential before running `.github/workflows/migrate-production.yml`.
