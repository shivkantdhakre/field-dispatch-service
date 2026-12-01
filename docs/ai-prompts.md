# AI prompts

This file logs the prompts actually used during development in chronological order, what was produced, what was corrected, and what required manual verification.

---

## 1. Session 1 — Initial Foundation, Architecture & Database Design

### Prompt
Requested Session 1 project setup:
1. Inspect workspace, Git, Node/pnpm/Docker/PostgreSQL versions, and preserve `README.md` and `SUBMISSION.md`.
2. Design the complete PostgreSQL schema (`users`, `jobs`, `job_assignments`, `part_usages`, `job_events`, `late_alert_dismissals`) and lifecycle/scheduling design.
3. Scaffold the `pnpm` monorepo (`apps/web` Next.js App Router + Tailwind CSS, `apps/api` NestJS + Prisma + `GET /health`), Docker Compose PostgreSQL, and `.env.example`.
4. Populate `docs/*.md` and create incremental Git commits.

### What was generated / changed
- Monorepo scaffolding (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`), `apps/web`, `apps/api` (`PrismaModule`, `HealthModule`, `env.config.ts`), `docker-compose.yml`, `.env.example`, `schema.prisma`, initial migration `20261201000000_init/migration.sql`, initial `docs/*.md`, and 6 Git commits (`bbd4220`..`f9bd9e4`).

### What was corrected / manually verified
- **Dependency selection:** Pinned stable `prisma@6.19.3`, `@prisma/client@6.19.3`, `next@15.5.29`, `@nestjs/core@^11.2.12`, and `typescript@~5.9.3` instead of prerelease `prisma@8.0.0-rc.36` and `typescript@7.0.2`.
- **Host port collision & Docker blocker:** Detected Windows `postgresql-x64-17` on port `5432` and `com.docker.service` stopped. Configured `${POSTGRES_PORT:-5432}:5432` in `docker-compose.yml` (local `.env` on `5433`).

---

## 2. Session 1 — Monorepo Prisma `.env` Diagnostic (`P1012`)

### Prompt
Asked why running `pnpm --filter api exec prisma migrate status` failed with `Error code: P1012: Environment variable not found: DATABASE_URL` and `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL Command "prisma" not found`.

### What was generated / verified
- Verified that `pnpm --filter api` executes from `apps/api` while `.env` lives at the repo root, and explained `dotenv -e ../../.env --` usage.

---

## 3. Session 1 Finalisation — Engineering Audit, Corrections & Database Verification

### Prompt
Requested full Session 1 audit: strengthen database constraints, finalise scheduling concurrency, last-tech unassignment policy, Vercel/Render auth architecture, and `APP_TIMEZONE=Asia/Kolkata`, verify live PostgreSQL migrations/constraints/triggers, update docs, and commit cleanly.

### What was generated / changed
- Added `APP_TIMEZONE` and strict `DATABASE_URL` validation (`env.config.ts`), `prisma:status` scripts, ESLint 9 flat config (`eslint .`), second migration `20261201010000_strengthen_constraints_and_indexes` (`chk_jobs_noncompleted_clears_completion`, `chk_job_events_metadata_is_object`, `job_assignments_unassigned_by_id_idx`), and updated `docs/*.md` across commits `962a6cb`..`402b121`.

### What was corrected & manually verified
- Confirmed `field_service_dispatch_postgres` healthy on `5433`, both migrations applied, `prisma migrate diff` empty, rolled-back SQL test confirming `trg_job_events_append_only`, `uq_job_assignments_active_job_technician`, and `CHECK` constraints, plus clean `pnpm prisma:generate` and `pnpm build` after stopping `pnpm dev`.

---

## 4. Session 2 — Secure Authentication, Role-Based Authorization & Core Job Management

### Prompt
Requested Session 2 implementation without adding Session 3+ features:
1. Inspect completed Session 1 codebase and docs (preserving user time entry in `docs/plan.md`).
2. Implement Argon2id authentication (`POST /auth/login`, `GET /auth/me`, `POST /auth/logout`), short-lived JWT (`15m`), live PostgreSQL active/role validation on every request, 5/min IP rate limiting on login, global `JwtAuthGuard` + `@Public()` opt-out + `RolesGuard`, and centralised `AllExceptionsFilter`.
3. Implement idempotent env-driven demo user seeding (`prisma/seed.ts`) for one Dispatcher and one Technician (no public registration).
4. Implement explicit Next.js same-origin BFF routes (`/api/auth/*`, `/api/jobs*`) with `HttpOnly`/`Secure`/`SameSite=Lax` cookies, `Origin`/`Referer` CSRF protection, `no-store` caching, and `BACKEND_API_URL` kept server-side.
5. Implement `JobsModule` (`POST /jobs`, server-paginated `GET /jobs`, `GET /jobs/:id` with technician `404` concealment, `PATCH /jobs/:id` with whitelist & `scheduleVersion` handling, `POST /jobs/:id/archive`, `POST /jobs/:id/restore`, and transactional `JobEvent` logging) plus Next.js UI screens (`/login`, authenticated `AppShell`, `/dashboard`, `/jobs`, `/jobs/new`, `/jobs/[id]`, `/jobs/[id]/edit`).
6. Write unit + PostgreSQL integration tests, update all docs + `SUBMISSION.md` stack, and commit incrementally.

### What was generated / changed
- **Backend (`apps/api`):** Installed `@nestjs/jwt@^11.0.2`, `@nestjs/passport@^11.0.5`, `passport`, `passport-jwt`, `@nestjs/throttler@^6.8.0`, `argon2@^0.45.2`, `jest@^29.7.0`, `ts-jest`, `supertest`. Updated `env.config.ts`, `.env.example`, `prisma/seed.ts`, `AllExceptionsFilter`, `UsersModule`, `AuthModule`, `JobsModule`, `AppModule`, `HealthController` (`@Public()`), `jest.config.ts`, `env.config.spec.ts`, and `test/auth-rbac-jobs.e2e-spec.ts`.
- **Frontend & BFF (`apps/web`):** `server-env.ts`, `bff.ts`, `auth-server.ts`, `datetime.ts`, `types.ts`, 7 explicit `/api/**` route handlers, `AppShell`, `LoginForm`, `JobsListClient`, `JobForm`, `JobDetailActions`, `JobBadges`, and `/`, `/login`, `/dashboard`, `/jobs`, `/jobs/new`, `/jobs/[id]`, `/jobs/[id]/edit`.
- **Docs:** Updated `docs/architecture.md`, `docs/schema.md`, `docs/plan.md`, `docs/decisions.md`, `docs/ai-prompts.md`, and stack summary in `SUBMISSION.md`.

### What was corrected & manually verified
- **Argon2id native binding check:** Verified `argon2.hash` (`argon2id`) and `argon2.verify` work natively on Windows Node `v22.14.0` before coding `AuthService` and `seed.ts`.
- **Jest hook timeout (`5000ms` -> `30000ms`):** Initial `pnpm test` run failed in `beforeAll` at `5000ms` because `prepareIsolatedTestDatabase()` runs `CREATE DATABASE` + `prisma migrate deploy` + Argon2id seeding. Added `testTimeout: 30000` in `jest.config.ts` and null-guarded `afterAll` cleanup.
- **Rate-limit attempt accounting:** In the isolated `ThrottlerGuard` test, sending 2 invalid `400` payloads plus 3 invalid `401` logins consumed all 5 attempts in the 60s window, so the test's 6th request hit `429` earlier than expected—confirming `ThrottlerGuard` triggers prior to controller execution. Adjusted test sequence to verify 2 `400`s + 3 uniform `401`s + 6th `429`.
- **Next.js root `.env` server fallback:** Verified Next.js (`apps/web`) does not load `../../.env` automatically, so added `ensureMonorepoEnvLoaded()` inside server-only `server-env.ts`.
- **End-to-end BFF & SSR verification:** Verified live `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (16/16 passing), `pnpm prisma:seed` idempotency, BFF CSRF `403`, `HttpOnly` cookie issuance without `accessToken` in JSON, SSR protected pages, logout `204` cookie clearing, and technician `403` enforcement.

---

## 5. Session 2.1 — Security Hardening, Concurrency Corrections, Regression Testing & Finalisation

### Prompt
Requested targeted security and concurrency hardening of Session 2 before Session 3 without introducing Session 3–6 features:
1. Remove permissive NestJS CORS so browser JS cannot bypass BFF `HttpOnly` cookie isolation.
2. Add production-safe guardrails to `test-db.ts` (`_test` DB requirement, production checks, `current_database()` check before `TRUNCATE`).
3. Serialize concurrent job mutations (`update`, `archive`, `restore`) via `SELECT ... FOR UPDATE` + optional `expectedUpdatedAt` (`409`) and permit descriptive edits on `COMPLETED` jobs (`200`) while blocking schedule edits (`409`).
4. Replace in-memory login throttling with PostgreSQL-backed rate limiting (`login_rate_limits`), signed BFF client IP forwarding (`BFF_CLIENT_IP_SECRET`), forged `X-Forwarded-For` rejection, and per-instance BFF pre-check.
5. Guard `prisma/seed.ts` against production execution, inactive-user reactivation, active-account overwrites, role conflicts, and password logging.
6. Standardise strict env validation (`apps/api` and `apps/web`) and sanitise `AllExceptionsFilter` logging with `x-request-id` correlation.
7. Expand automated regression tests, update docs + `SUBMISSION.md`, and verify live workspace + BFF checks.

### What was generated / changed
- **Schema & Migrations (`apps/api/prisma/`):** Added `LoginRateLimit` model and migration `20261201020000_add_login_rate_limits` (`chk_login_rate_limits_positive_count`, `chk_login_rate_limits_window_order`, `login_rate_limits_expires_at_idx`), hardened `seed.ts`, updated `.env.example`.
- **Backend (`apps/api/src/`):** Removed `app.enableCors` in `main.ts`, removed `@nestjs/throttler` and `CORS_ORIGIN`, added `LoginRateLimitService` & `LoginRateLimitGuard`, added `FOR UPDATE` + `expectedUpdatedAt` + completed-job policy in `JobsService`/`UpdateJobDto`, tightened `env.config.ts`, sanitised `AllExceptionsFilter`.
- **Frontend/BFF (`apps/web/src/`):** Added `rate-limit-bff.ts`, signed `x-bff-client-ip` forwarding in `lib/bff.ts`, aligned `server-env.ts` validation, enabled descriptive edits (`expectedUpdatedAt` + disabled schedule inputs) on `COMPLETED` jobs in `JobForm`, `JobsListClient`, `JobDetailActions`, and `/jobs/[id]/edit`.
- **Tests (`apps/api/`):** Hardened `test/helpers/test-db.ts` and `create-test-app.ts`; added/updated `env.config.spec.ts`, `all-exceptions.filter.spec.ts`, `test-db-safety.spec.ts`, `seed-safety.e2e-spec.ts`, `session2-hardening.e2e-spec.ts`, and `auth-rbac-jobs.e2e-spec.ts`.
- **Docs:** Updated `docs/architecture.md`, `docs/schema.md`, `docs/decisions.md`, `docs/plan.md`, `docs/ai-prompts.md`, and `SUBMISSION.md` Goal checklist.

### What was corrected & manually verified
- **Live BFF rate-limit accounting during E2E check:** An initial live verification script asserted 5 additional failed logins after 1 successful login in the same 60s IP window; the 5th failure (6th total from that IP) returned `429` directly from `rate-limit-bff.ts` before hitting NestJS, confirming BFF pre-check + PostgreSQL throttling parity. Adjusted script to test 1 login + 4 failures + 6th `429`.
- **Prisma schema field name vs. DTO field:** Corrected scratch E2E setup script from `description` to Prisma column/field `workDescription`.
- **Verification results:** Confirmed `pnpm typecheck`, `pnpm lint`, `pnpm test` (6 suites, 38 tests passing), `pnpm build`, live `next start` + `apps/api/dist/main.js` security/concurrency verification, and idempotent `pnpm prisma:seed` all passed cleanly.

---

## 6. Session 2.2 — Final Configuration Hardening, Database Safety & Deployment Readiness

### Prompt
Requested closing final configuration, proxy-trust, secret-separation, and test-database safety gaps from the Session 2 review without introducing Session 3–6 domain features:
1. Require `ALLOW_REMOTE_TEST_DB=true` + exact `TEST_DATABASE_ALLOWED_HOSTS` allowlisting (no wildcards/prod host patterns) and verify live PostgreSQL identity + least-privilege non-superuser role before `TRUNCATE` or migration, moving local test-DB creation outside ordinary Jest runs.
2. Consult official Render and Vercel proxy header documentation and implement explicit `TRUST_PROXY_HOPS` (`0` default) / `TRUST_PROXY_CIDRS` proxy trust in NestJS bootstrap + Next.js BFF without blanket `trust proxy: true`.
3. Make production environment configuration fail closed in both API and BFF (mandatory `APP_ORIGIN`, `BACKEND_API_URL`, `JWT_ACCESS_TTL`, `APP_TIMEZONE`, `BFF_CLIENT_IP_SECRET`, and dedicated `LOGIN_RATE_LIMIT_HMAC_SECRET`; zero silent localhost/dev fallbacks) and ensure identical JWT TTL parsing.
4. Separate `LOGIN_RATE_LIMIT_HMAC_SECRET` from `JWT_ACCESS_SECRET` and `BFF_CLIENT_IP_SECRET` in `LoginRateLimitService`, update `.env.example` and docs, add full unit + PostgreSQL integration tests, and commit cleanly.

### What was generated / changed
- **Test DB & Provisioning:** Hardened `apps/api/test/helpers/test-db.ts` (`normalizeHostname`, `parseAllowedRemoteHosts`, `hasProductionHostPattern`, `queryAndVerifyLiveTestDatabaseIdentity`, `validateLiveTestDatabaseIdentity`), created external local provisioning script `apps/api/prisma/provision-local-test-db.ts` + `"test:provision-db"` script, provisioned least-privilege `dispatch_test` PostgreSQL role isolated from dev DB `field_service_dispatch`.
- **Proxy Trust & Env Validation:** Created `apps/api/src/common/config/proxy-trust.ts` (`configureExpressProxyTrust`, `buildTrustedProxyPredicate` with `net.BlockList` + `::ffff:` normalization), updated `main.ts`, `create-test-app.ts`, `env.config.ts`, `server-env.ts`, `rate-limit-bff.ts`, `login/route.ts`, `.env.example`, and local ignored `.env`.
- **Key Separation & Guard Hardening:** Updated `LoginRateLimitService` to hash with dedicated `LOGIN_RATE_LIMIT_HMAC_SECRET` and tightened hex HMAC validation in `LoginRateLimitGuard`.
- **Tests & Docs:** Updated `test-db-safety.spec.ts`, `env.config.spec.ts`, `session2-hardening.e2e-spec.ts`; added `apps/api/test/web-bff-security.spec.ts`; updated `docs/architecture.md`, `docs/schema.md`, `docs/decisions.md`, `docs/plan.md`, and `docs/ai-prompts.md` (preserving `SUBMISSION.md`'s honest checklist).

### What was corrected & manually verified
- **Vercel/Render proxy header lookup:** Checked official Render & Vercel reverse-proxy header behavior via web search so proxy docs reflect only verified behavior (`VERCEL=1` `x-vercel-forwarded-for`, Render `X-Forwarded-For` right-to-left caveats without inventing static IP ranges).
- **Fixed Jest/ts-jest diagnostics:** Replaced `import type { NextRequest } from 'next/server'` in `rate-limit-bff.ts` with structural `HeaderReadableRequest` so `apps/api` Jest tests validate `apps/web` modules cleanly; explicitly typed `nodeEnv: string | undefined` in `server-env.ts` to match Next.js `NODE_ENV` union types; passed explicit `trustProxyHops`/`trustProxyCidrs` options into `createTestApp()` because `@nestjs/config`'s static `AppModule` decorator evaluates `.env` at import time.
- **Verification results:** Passed `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (**7 suites, 53 tests passing** using least-privilege `dispatch_test`), `pnpm build`, live `dist/main.js` missing-secret startup rejection, live `dispatch_test` dev-DB block check, live `next start` + API HTTP verification, and idempotent `pnpm prisma:seed`.


---

## 7. Session 3 — Technician Assignment & Scheduling Engine

### Prompt
Requested full Session 3 implementation without prematurely adding Session 4–6 features:
1. Verify baseline Git state (`main` at `fc9f7779aaf511d146873f4fa374a4b4bffe8f98`), existing schema, and tests.
2. Implement dispatcher-only technician assignment (`POST /jobs/:jobId/assignments`), soft unassignment (`DELETE /jobs/:jobId/assignments/:assignmentId`), atomic reassignment (`PATCH /jobs/:jobId/assignments/:assignmentId`), and active technician roster (`GET /technicians`), including `assignmentId` in `JobResponseDto`.
3. Enforce the 10-step `prisma.$transaction` (`10_000 ms`, `READ COMMITTED`) deterministic job-then-technician `FOR UPDATE` sorted-UUID locking protocol and half-open `[start, end)` UTC overlap checks across assignment, reassignment, `JobsService.update()` schedule edits, and `JobsService.restore()` on assigned jobs, plus Decision 14 last-technician rules and `UNASSIGNED <-> ASSIGNED` consistency.
4. Implement explicit Next.js BFF routes (`/api/technicians`, `/api/jobs/[id]/assignments`, `/api/jobs/[id]/assignments/[assignmentId]`, `/api/my-jobs`), dispatcher assignment modal with structured `409` conflict details, and technician `/my-jobs` view + role-aware navigation.
5. Add unit, overlap boundary, and multi-instance concurrency tests (Tests A–G), update `docs/*.md` and `SUBMISSION.md`, verify live builds/BFF, and commit incrementally.

### What was generated / changed
- **Backend (`apps/api/src/`):** Added `SchedulingModule`/`SchedulingService`, `AssignmentsModule`/`AssignmentsController`/`AssignmentsService` + DTOs, `TechniciansController` + `UsersService.listActiveTechnicians()`, `job-response.mapper.ts` (exposing `assignmentId`), `ListMyJobsQueryDto` + `GET /jobs/my`, and integrated technician locking + overlap validation into `JobsService.update()` and `JobsService.restore()`. Zero schema migrations were needed.
- **BFF & Frontend (`apps/web/src/`):** Added `DELETE` support to `forwardJsonToBackend()` in `lib/bff.ts`, conflict types in `lib/types.ts`, 4 explicit BFF routes (`/api/technicians`, `/api/jobs/[id]/assignments`, `/api/jobs/[id]/assignments/[assignmentId]`, `/api/my-jobs`), `ConflictAlert`, `AssignmentModal`, `JobDetailClient`, `MyJobsClient`, updated `JobsListClient`, `JobDetailActions`, `JobForm`, `AppShell`, `/jobs`, `/jobs/[id]`, `/dashboard`, and added `/my-jobs` and `/technicians`.
- **Tests & Docs:** Added `src/scheduling/scheduling.service.spec.ts` and `test/assignments-scheduling.e2e-spec.ts`; updated `docs/architecture.md`, `docs/schema.md`, `docs/decisions.md`, `docs/plan.md`, `docs/ai-prompts.md`, and `SUBMISSION.md`.

### What was corrected & manually verified
- **Prisma Proxy spread in rollback tests:** Initial E2E rollback assertions copied `tx` with `{ ...tx }`, which broke Prisma's internal Proxy (`tx.$queryRaw is not a function`). Replaced with `new Proxy(tx, ...)` so `lockJobRowsForUpdate` and PostgreSQL writes execute before the simulated `jobEvent.create` failure triggers a real DB rollback.
- **Preserving Session 2 `GET /jobs` vs. non-archived `/my-jobs`:** Kept `GET /jobs` unchanged (so Session 2's `auth-rbac-jobs.e2e-spec.ts` archived-assigned expectation passes) and introduced `GET /jobs/my` + `/api/my-jobs` for `/my-jobs` active non-archived technician pagination.
- **Clock-skew protection & restore race:** Used PostgreSQL `clock_timestamp()` clamped `>= assignedAt` for `unassignedAt` (`chk_job_assignments_chronology`), and extended `JobsService.restore()` to lock active technicians and check overlaps when restoring non-completed assigned jobs.
- **Verification results:** Passed `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, `pnpm build` (`nest build` + `next build`), `pnpm test` (**9 suites, 71 tests passing** against isolated `field_service_dispatch_test` with `dispatch_test`), and live `next start` + `dist/main.js` HTTP/BFF/SSR checks. Attempted live Chrome DevTools browser verification via the `browser` subagent, which reported an environment block because Chrome remote debugging (`DevToolsActivePort`) was not active on the host.


---

## 8. Session 3.1 — Final Audit, Deterministic Event Ordering & Frontend Verification

### Prompt
Requested targeted Session 3.1 hardening and verification without starting Session 4–6 features:
1. Verify `main` baseline (`db4f1e92ce7474e825edeb648c5943ee6291025f`), remote sync, and inspect all `jobEvent.create` call sites and UI availability terminology.
2. Implement deterministic per-job event sequencing (`jobs.last_event_sequence`, `job_events.event_sequence`, unique `(job_id, event_sequence)`) via an additive migration with historical backfill, plus a shared `JobEventService` used by all seven existing event producers.
3. Add comprehensive tests covering sequential allocation, reassignment ordering, multi-event transactions, multi-instance concurrency, transaction rollbacks, and migration backfill/trigger checks.
4. Correct the misleading `Availability Status` label on `/technicians` to `Account Status` and audit frontend wording.
5. Verify dispatcher assignment/conflict/refresh and technician `/my-jobs` flows in a real headless browser, update documentation, and commit incrementally.

### What was generated / changed
- **Schema & Migration (`apps/api/prisma/`):** Updated `schema.prisma` (`Job.lastEventSequence`, `JobEvent.eventSequence`, `@@unique([jobId, eventSequence], map: "uq_job_events_job_sequence")`) and added `migrations/20261201030000_add_job_event_sequence/migration.sql` (disabling `trg_job_events_append_only` only during the backfill `UPDATE`, syncing `last_event_sequence`, re-enabling the trigger, and adding constraints/index).
- **Backend (`apps/api/src/`):** Added `EventsModule` / `JobEventService` (`apps/api/src/events/`) and migrated all `jobEvent.create` calls in `JobsService` and `AssignmentsService`. Updated `auth-rbac-jobs.e2e-spec.ts` transaction rollback spy to preserve Prisma `Proxy` methods (`$queryRaw`), and added `apps/api/test/job-event-sequence.e2e-spec.ts`.
- **Frontend & Browser E2E (`apps/web/`):** Updated `/technicians` (`Account Status`) and `AssignmentModal.tsx` copy; added `@playwright/test@1.65.1`, `playwright.config.ts`, `test:e2e` script, and `e2e/session3-browser.spec.ts` using existing local `ms-playwright` Chromium; updated `.gitignore` and `eslint.config.mjs`.
- **Docs:** Updated `docs/schema.md`, `docs/decisions.md`, `docs/architecture.md`, `docs/plan.md`, `docs/ai-prompts.md`, and `SUBMISSION.md`.

### What was corrected & manually verified
- **Trigger handling during backfill migration:** Because `trg_job_events_append_only` blocks `UPDATE` on `job_events`, the migration disables and re-enables only that user trigger inside the single migration transaction (compatible with least-privilege `dispatch_test` table ownership).
- **Auth rollback spy compatibility (`auth-rbac-jobs.e2e-spec.ts`):** Updated the existing `{ ...tx }` mock in `auth-rbac-jobs.e2e-spec.ts` to use `new Proxy(tx, ...)` so `JobEventService`'s `$queryRaw` sequence allocation executes and rolls back cleanly inside PostgreSQL.
- **Prisma `createdAt` behavior in test 4.3:** Verified that Prisma `@default(now())` passes JS timestamps per query (causing 7ms differences between consecutive calls in one transaction); expanded test 4.3 to verify both 3 `JobEventService` calls and 2 `CURRENT_TIMESTAMP` inserts sharing an identical DB timestamp receive consecutive sequences `1..6`.
- **Playwright strict-mode & fixture email constraint:** Fixed a test fixture email typo tripped by `chk_users_email_normalized` and scoped navigation locators to `Primary navigation` to avoid duplicate link strict-mode matches; verified `pnpm test` (**10 suites, 77 tests**) and `pnpm --filter web test:e2e` (**1 passed in headless Chromium**), plus `prisma:validate`, `prisma:status`, `prisma:generate`, `prisma migrate diff`, `typecheck`, `lint`, and `build`.


---

## 9. Session 3.2 — Fix Migration Atomicity

### Prompt
Requested targeted fix for migration atomicity in `20261201030000_add_job_event_sequence` without altering sequencing logic, scheduling, or unrelated features:
1. Inspect migration history first to confirm whether `20261201030000_add_job_event_sequence` reached any shared, staging, or production database before amending or adding a corrective migration.
2. Wrap all operations in `20261201030000_add_job_event_sequence/migration.sql` inside explicit PostgreSQL `BEGIN;` and `COMMIT;` boundaries around `DISABLE TRIGGER`, historical backfill, and `ENABLE TRIGGER`.
3. Verify failure-path rollback after disabling the append-only trigger and re-run the migration from the pre-Session-3.1 schema on a fresh isolated `_test` database.
4. Run the full regression pipeline, update migration docs, and commit/push incrementally.

### What was generated / changed
- **Migration (`apps/api/prisma/migrations/20261201030000_add_job_event_sequence/migration.sql`):** Wrapped the entire migration script in explicit PostgreSQL `BEGIN;` and `COMMIT;` transaction boundaries.
- **Migration Verification Test (`apps/api/test/job-event-sequence.e2e-spec.ts`):** Added test `4.7 Migration atomicity & failure-path rollback` testing deliberate failure right after `DISABLE TRIGGER "trg_job_events_append_only"`, confirming complete transaction rollback (trigger enabled, no partial schema artifacts), and verifying clean backfill + counter sync + trigger enforcement on success.
- **Docs (`docs/schema.md`, `docs/decisions.md`, `docs/plan.md`, `docs/ai-prompts.md`):** Documented explicit `BEGIN;`/`COMMIT;` transaction boundaries, failure-rollback guarantees, and Session 3.2 verification.

### What was corrected & manually verified
- **PostgreSQL `psql` execution & dev DB checksum sync:** Inspected row counts across every table in `field_service_dispatch` (`users: 2` seed accounts only, `0` rows across `jobs`, `job_assignments`, `job_events`, `part_usages`, `late_alert_dismissals`, and `login_rate_limits`), verified zero staging/prod targets exist, tested failure-path rollback and fresh pre-Session-3.1 migration via `psql -v ON_ERROR_STOP=1` and `prisma migrate deploy` against isolated `field_service_dispatch_test` (`dispatch_test`), then recreated disposable `field_service_dispatch` cleanly via `prisma migrate reset --force --skip-seed` + `pnpm prisma:seed` (zero manual edits to `_prisma_migrations`) so both DBs share matching checksum `62fbdd328ef3...` (`prisma migrate dev` in sync). Also ran the full local Prisma, TypeScript, lint, build, backend Jest (`pnpm test`: **10 suites, 78 tests**), and Playwright Chromium (`pnpm --filter web test:e2e`: **1 passed**) suite (note: no `.github` CI workflow exists in the repo, so verification remains local).

---

## 10. Session 4 — Job Lifecycle, Parts Used, Notes & Immutable Timeline

### Prompt
Requested complete Session 4 implementation end-to-end against real PostgreSQL and live Next.js/NestJS without starting Session 5–6 features:
1. Verify baseline (`main` at `8036a8447494a9f59d2b89a6fe9e7c72459812fb`), existing modules, and dev/test migration checksum parity without touching the development database.
2. Implement forward-only lifecycle transitions (`PATCH /jobs/:jobId/status`) for actively assigned technicians with `expectedUpdatedAt` `409` checks, job-then-technician locking during completion, and `STATUS_CHANGED`/`JOB_COMPLETED` events via `JobEventService`.
3. Implement decimal-safe `PartUsage` recording & bounded listing (`POST/GET /jobs/:jobId/parts`), completion gate (`completionNote` + `>= 1` part), and atomic `PART_RECORDED` events.
4. Implement immutable notes (`POST /jobs/:jobId/notes` using `NOTE_ADDED`) and paginated `eventSequence DESC` timeline (`GET /jobs/:jobId/events`) with `404` technician concealment.
5. Implement explicit Next.js BFF routes, `/jobs/[id]` lifecycle/parts/notes/timeline UI, Jest/PG concurrency tests, Playwright Chromium tests, updated docs + `SUBMISSION.md`, and incremental pushed commits.

### What was generated / changed
- **Backend (`apps/api/src/`):** Added `job-access.helper.ts`, `TransitionJobStatusDto`, `JobsService.transitionStatus()` + `PATCH /jobs/:id/status`, `PartsModule` (`PartsController`, `PartsService`, DTOs for `POST/GET /jobs/:jobId/parts`), and `JobEventsController` + `JobEventService.addNote()` / `listJobEvents()` (`POST /jobs/:jobId/notes`, `GET /jobs/:jobId/events`) registered in `AppModule`. Zero schema migrations required.
- **BFF & Frontend (`apps/web/src/`):** Added `readJsonObjectBody` in `lib/bff.ts`, Session 4 types in `lib/types.ts`, 4 explicit BFF routes under `app/api/jobs/[id]/{status,parts,notes,events}/route.ts`, `JobLifecyclePanel`, `JobPartsPanel`, `JobNotesPanel`, `JobTimelinePanel`, wired into `JobDetailClient`, and updated `MyJobsClient`, `AppShell`, and `/dashboard`.
- **Tests & Docs:** Added `apps/api/test/session4-lifecycle-parts-events.e2e-spec.ts` and `apps/web/e2e/session4-browser.spec.ts`; updated `docs/*.md` and `SUBMISSION.md`.

### What was corrected & manually verified
- **Next.js App Router dynamic slug constraint:** Reused the existing `/api/jobs/[id]` directory for `status`, `parts`, `notes`, and `events` BFF routes so Next.js 15 builds cleanly without conflicting `[id]` vs `[jobId]` sibling slugs.
- **Playwright strict-mode `<li>` isolation & port cleanup:** Built `JobNotesPanel` and `JobTimelinePanel` with `<article>` elements (avoiding `<li>` collisions with Session 3's `page.locator('li', { hasText: 'Arjun Nair' })`) and added `waitForPortFree` + `stopProcessAndWait` in `session4-browser.spec.ts` so sequential Playwright specs start cleanly on ports `3100`/`3101`.
- **Verification results:** Verified `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (11 suites, 88 tests passing), and `pnpm --filter web test:e2e` (2 Playwright Chromium specs passing).

---

## 11. Session 4.1 — Final Hardening & Closure

### Prompt
Requested three targeted closure fixes on `main` (`a490281aff5b72e65573f5463a30cbaaaa441aee`) before marking Session 4 closed:
1. Replace generic timeline event metadata serialization in `JobEventService` with an explicit event-type-specific allowlist and nested validation (`sanitizeEventMetadata`), plus tests injecting unexpected top-level/nested fields.
2. Complete >100 record pagination (`Load older` control, counts, deduplication, error/retry, reset-on-add without reload) in `JobPartsPanel` and `JobNotesPanel`, plus backend/browser tests with >100 parts and >100 notes.
3. Add `.github/workflows/ci.yml` (Node.js 22, pnpm `10.6.5`, ephemeral PostgreSQL 17 service, least-privilege `_test` provisioning, ephemeral secrets, Prisma checks, typecheck, lint, build, Jest, Playwright Chromium E2E) and verify full local regression + pushed CI run pass.

### What was generated / changed
- **API & Unit/E2E Tests (`apps/api/`):** Added `src/events/event-metadata.sanitizer.ts` and `event-metadata.sanitizer.spec.ts`, wired `sanitizeEventMetadata` into `JobEventService.mapJobEventToDto`, updated `PartsService.listParts` ordering to `createdAt DESC, id DESC`, and expanded `test/session4-lifecycle-parts-events.e2e-spec.ts` with metadata injection and 105-item pagination tests.
- **Web Pagination & Browser Tests (`apps/web/`):** Completed incremental pagination, error/retry, and Page-1 reset triggers across `JobPartsPanel.tsx`, `JobNotesPanel.tsx`, and `JobDetailClient.tsx`, and added a >100-item Playwright browser test in `e2e/session4-browser.spec.ts`.
- **CI & Docs:** Added `.github/workflows/ci.yml` and updated `docs/*.md` and `SUBMISSION.md`.

### What was corrected & manually verified
- **Relative seed timestamps for high-volume browser pagination test:** Adjusted `highVolumeJob` seeded part timestamps to be relative to `Date.now() - 1_000_000` so newly submitted live `Part 106` records always sort ahead of seeded items regardless of host/CI wall-clock date.
- **Verification results:** Executed the full local pipeline (`pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` — **12 suites, 94 tests**, and `pnpm --filter web test:e2e` — **3 Playwright Chromium specs**) and verified green GitHub Actions CI on the pushed `main` commit.

---

## 12. Session 5 — Dashboard, Smart Dispatch, CSV Export & Running-Late Alerts

### Prompt
Requested complete end-to-end Session 5 implementation on `main` (`cbd2c359f71d48c0c3a635e2d7c4a36d37e84abd`) without introducing Session 6 cloud/seed features:
1. Feature A: Server-side job search (customer, site, description, exact UUID), filtering (`status`, `priority`, active `technicianId`, `APP_TIMEZONE` date range, `includeArchived`), and allowlisted deterministic sorting (`GET /jobs` + upgraded `JobsListClient` with 300 ms debounce and stale-response cancellation).
2. Feature B: Dispatcher dashboard operational KPIs, 5-status non-archived breakdown, active technician workload (including zero-workload technicians, omitting emails/hashes), and 14-day `APP_TIMEZONE` completion chart by `completedAt` (`GET /dashboard/summary`, plus isolated technician dashboard workspace).
3. Feature C: Dispatcher partial-success bulk technician assignment (`POST /jobs/bulk-assign`) reusing `AssignmentsService.assign()` sequentially per job (`1..50` unique UUIDs), confirmation UI, per-job outcomes, and activated **Bulk Dispatch** navigation.
4. Feature D: Daily dispatch CSV export (`GET /reports/daily-dispatch.csv?date=YYYY-MM-DD`) in `APP_TIMEZONE` with RFC 4180 serialization, spreadsheet formula-injection neutralization without corrupting numeric duration, raw-byte `no-store` BFF streaming, and UI export control.
5. Feature E: Running-late alerts (`GET /late-alerts`, `POST /late-alerts/:jobId/dismiss`) using derived `scheduledStartAt + estimatedDurationMinutes` against PostgreSQL `clock_timestamp()`, reusing `LateAlertDismissal` `(job_id, schedule_version)` uniqueness, plus activated **Alerts** view and auto-refreshing navigation badge.
6. Update docs + `SUBMISSION.md`, verify local regression + dev DB safety, push commits, and verify GitHub Actions CI.

### What was generated / changed
- **Backend (`apps/api/src/`):** Added `common/utils/timezone.util.ts` + `timezone.util.spec.ts`, updated `ListJobsQueryDto` and `JobsService.list()`, added `LateAlertsModule` (`late-alerts/*`), `DashboardModule` (`dashboard/*`), `BulkAssignmentsController` + `BulkAssignJobsDto` + `AssignmentsService.bulkAssign()`, `ReportsModule` (`reports/*`, `csv.util.ts`, `csv.util.spec.ts`), and registered new modules in `AppModule`. Zero schema migrations were needed.
- **BFF & Frontend (`apps/web/src/`):** Updated `lib/types.ts`, added `lib/alerts-events.ts`, added explicit BFF routes `/api/dashboard/summary`, `/api/jobs/bulk-assign`, `/api/reports/daily-dispatch.csv`, `/api/late-alerts`, `/api/late-alerts/[jobId]/dismiss`, tightened `/api/jobs` query allowlist, added `DailyCsvExportControl`, `DispatcherDashboardClient`, `TechnicianDashboardClient`, `LateAlertsClient`, `/alerts`, `/bulk-dispatch`, upgraded `JobsListClient` & `AppShell`, and wired `notifyLateAlertsChanged()` in `JobDetailActions` and `JobForm`.
- **Tests & Docs:** Added `apps/api/test/session5-operations.e2e-spec.ts` and `apps/web/e2e/session5-browser.spec.ts`; updated `docs/architecture.md`, `docs/schema.md`, `docs/decisions.md`, `docs/plan.md`, `docs/ai-prompts.md`, and `SUBMISSION.md`.

### What was corrected & manually verified
- **Test fixture order & DTO trimming during E2E authoring:** Updated multi-technician CSV/late-alert test fixtures in `session5-operations.e2e-spec.ts` to use distinct `assignedAt` timestamps (eliminating identical-timestamp UUID ordering ties), fixed a double-quote-stripping helper into a single-pass RFC 4180 parser, and inserted the leading-tab CSV fixture via Prisma so `CreateJobDto` whitespace trimming did not strip `\t` before testing CSV tab neutralization.
- **Playwright `getByRole('alert')` strict-mode collision:** Scoped the stale-version alert assertion in `session5-browser.spec.ts` away from Next.js's built-in hidden `#__next-route-announcer__` `role="alert"` node.
- **Verification results:** Passed `pnpm prisma:validate`, `pnpm prisma:status`, `pnpm prisma:generate`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (**15 suites, 109 tests**), and `pnpm --filter web test:e2e` (**4 Playwright Chromium specs**), plus confirmed zero changes to the development database and green GitHub Actions CI on the pushed `main` commit.

---

## 13. Session 6 — Final Demo Data, Deployment Readiness & Verification

### Prompt
Requested completing Session 6 end-to-end on `main` (`546dda4edf59835bb21ae6930bfafced293d5420`):
1. Audit deployment readiness (`package.json`, Prisma migrations, BFF/API env configs, `main.ts`, `/health`) and fix `main.ts` / `env.config.ts` to prefer hosting-provided `PORT` over `API_PORT` and bind `0.0.0.0` with validation and tests.
2. Extend `apps/api/prisma/seed.ts` with target-database production safeguards (`ALLOW_PRODUCTION_SEED=true` + `SEED_TARGET_DATABASE` + live `current_database()`) and an idempotent ~30–40-job operational dataset across 1 dispatcher and >= 5 technicians, covering 14-day completions, today's queue, unassigned bulk-dispatch candidates, active `EN_ROUTE`/`ON_SITE`, multi-tech assignments, zero-active-workload technician, visible/dismissed/re-alerted late alerts, parts, notes, immutable sequence-checked events, and non-overlapping schedules.
3. Add comprehensive seed, port, and health tests, plus deployment configuration (`render.yaml`, manual `workflow_dispatch` production migration workflow, `docs/deployment.md` runbook).
4. Provision managed PostgreSQL, deploy API (Render) and Web (Vercel), seed cloud DB, execute end-to-end cloud smoke tests, update `docs/*.md` and `SUBMISSION.md`, verify local + CI regression, and report final status honestly.

### What was generated / changed
- **Runtime Port & Health (`apps/api/src/`):** Added `parseTcpPort` & `resolveApiPort` in `common/config/env.config.ts`, updated `main.ts` to listen on `PORT` (fallback `API_PORT`/`3001`) bound to `0.0.0.0`, added `localDateTimeToUtc` in `common/utils/timezone.util.ts`, and added unit tests (`env.config.spec.ts`, `timezone.util.spec.ts`, `health/health.controller.spec.ts`).
- **Demo Seed & Tests (`apps/api/prisma/`, `apps/api/test/`):** Added `prisma/demo-dataset.ts` (37 deterministic fictional jobs), extended `prisma/seed.ts` (`SEED_TARGET_DATABASE` confirmation, `SEED_ADDITIONAL_TECHNICIANS`, atomic per-job transactions, crash-safe idempotency), updated `.env.example`, added `prisma/seed.spec.ts`, and expanded `test/seed-safety.e2e-spec.ts`.
- **Deployment Config & Docs:** Added `render.yaml`, `.github/workflows/migrate-production.yml`, and `docs/deployment.md`; updated `docs/architecture.md`, `docs/decisions.md`, `docs/plan.md`, `docs/ai-prompts.md`, and `SUBMISSION.md`.

### What was corrected & manually verified
- **Stale background `pnpm dev` collision on Windows:** Initial `next build` failed with `[Error: Invariant: no direct app page entry found for /_not-found]` and `prisma generate` failed with `EPERM` on `query_engine-windows.dll.node` because pre-existing `pnpm dev` (`nest start --watch` / `next dev`) processes from an earlier session were holding `.next` and Prisma DLL locks. Stopped those workspace dev processes, cleaned `.next`, and re-ran `prisma:generate` + `pnpm build` cleanly.
- **`structuredClone` vs Jest VM realm prototype check:** In `prisma/seed.spec.ts`, cloning a plan with `structuredClone` produced objects whose prototype belonged to the outer Node realm rather than the Jest VM realm, causing `isPlainObject()` in `sanitizeEventMetadata()` to reject valid cloned metadata. Replaced `structuredClone` with direct calls to `buildDemoDatasetPlan()` inside the Jest realm.
- **Repeat-seed behavior after technician deactivation:** Refined `seedDemoDataset()` in `seed.ts` so if all seeded jobs already exist and an admin later deactivated a demo technician, re-running the seed skips existing jobs and leaves the inactive technician deactivated rather than failing an up-front active-count check.
- **CI test database name mismatch (`6cea0c8`):** GitHub Actions CI run `46640384741` failed in `seed-safety.e2e-spec.ts` because `SEED_TARGET_DATABASE` was hardcoded as `'field_service_dispatch_test'` while CI provisions `'field_service_dispatch_ci_test'`. Replaced the hardcoded literal with `parseSeedDatabaseUrl(testDbUrl).databaseName` derived from `prepareIsolatedTestDatabase()`.
- **Cloud provisioning, `-pooler` recovery & live HTTPS verification (2026-12-01):** Provisioned Neon `neondb` (`ap-southeast-1`), Render (`https://field-dispatch-service.onrender.com`), and Vercel (`https://field-dispatch-service.vercel.app`). During initial hosted seeding on Neon `-pooler`, Run 1 created the 6 demo users and hit `Transaction API error: Transaction not found` during an interactive transaction; switching to Neon's direct endpoint confirmed `4` applied migrations via `prisma migrate status`, succeeded GitHub Actions `Migrate Production Database` (`46648259153`), and allowed Run 2 of `seed.ts` to recover idempotently (`users=6` unchanged, `jobs_created=37`, `assignments_created=31`, `parts_created=21`, `events_created=153`, `dismissals_created=2`). Verified all Dispatcher, Technician, RBAC, CSRF, CSV, scheduling conflict, late-alert, bundle-hygiene, `/health`, and rate-limit flows live via Playwright Chromium against Vercel and Render. Updated `SUBMISSION.md` and `docs/*.md` (noting the skipped Neon DB password rotation).

---

## 14. Post-Session 6 — Phase Time Tracking & Neon Password Rotation Documentation Update

### Prompt
User updated actual implementation time spent across every phase in `docs/plan.md`, rotated the Neon database password in the Neon Console, and requested updating documentation accordingly, committing, and pushing the changes.

### What was verified & changed
- **Time Totals Verified (`docs/plan.md` & `SUBMISSION.md`):** Aggregated all user-entered phase durations in `docs/plan.md` (`1 hour 54 minutes`, `~1.2 hours`, `~25 minutes`, `~25 minutes`, `~45 minutes`, `~15 minutes`, `~10 minutes`, `~1 hour`, `25 minutes`, `~1 hour`, `2 hours 50 minutes`) into **~10 hours 21 minutes** total and replaced the placeholder timing note in `SUBMISSION.md`.
- **Live Cloud Connectivity Check After Neon Password Rotation:** Verified `GET https://field-dispatch-service.onrender.com/health` (`2026-12-01T18:07:30.304Z`) returned `200 OK` (`{"status":"ok","database":"connected"}`) and `GET https://field-dispatch-service.vercel.app/login` returned `200 OK`, confirming Render runtime `DATABASE_URL` connectivity post-rotation (while explicitly noting `PRODUCTION_DATABASE_URL` in GitHub Environment `production` is not readable via local Git tools).
- **Documentation Updated:** Removed the stale skipped-rotation caveat from `SUBMISSION.md` and `docs/plan.md`, updated `docs/deployment.md` redeploy/rotation checklist to include `PRODUCTION_DATABASE_URL`, and appended Section 14 in `docs/ai-prompts.md`.
