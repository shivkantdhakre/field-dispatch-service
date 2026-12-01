# Architecture

> **Status key:** Throughout this document, **Implemented (Sessions 1–6)** describes components built and verified in repository code and local/CI verification, while **Cloud Provisioning Target (Session 6)** describes the hosted Neon/Supabase, Render, and Vercel deployment topology configured in [`render.yaml`](../render.yaml), [`.github/workflows/migrate-production.yml`](../.github/workflows/migrate-production.yml), and [`docs/deployment.md`](deployment.md).

---

## 1. System Overview

Field Service Dispatch is structured as a **TypeScript modular monolith** inside a `pnpm` workspace monorepo. It coordinates ~12 field technicians across plumbing, HVAC, and appliance repair jobs with two roles (`DISPATCHER` and `TECHNICIAN`).

```text
field-service-dispatch/
├── .github/workflows/ci.yml  # GitHub Actions Node 22 + pnpm 10.6.5 + PostgreSQL 17 CI pipeline
├── apps/
│   ├── web/    # Next.js 15 (App Router, React 19, Tailwind CSS v4) + Same-Origin BFF
│   └── api/    # NestJS 11 REST API + Prisma 6 ORM + SQL migrations
├── docs/       # Architecture, schema, plan, decisions, AI prompt log
├── docker-compose.yml
└── .env.example
```

### Component Topology

```mermaid
flowchart LR
    Browser["Browser UI<br/>(No JWT in JS / localStorage)"]
    Web["apps/web<br/>Next.js App Router + Explicit BFF Route Handlers<br/>Local: :3000 | Prod: Vercel"]
    Api["apps/api<br/>NestJS REST API (Global JWT + Roles Guards, ValidationPipe)<br/>Local: :3001 | Prod: Render"]
    Db[("PostgreSQL 17<br/>Prisma ORM + SQL Constraints & Append-Only Trigger<br/>Local: Docker Compose (:5433/:5432) | Prod: Managed PG")]

    Browser -->|"Same-origin pages + /api/* (HttpOnly cookie + Origin check)"| Web
    Web -->|"Server-to-server REST JSON (Authorization: Bearer JWT)"| Api
    Api -->|"Prisma Client + ACID Transactions"| Db
```

---

## 2. Moving Pieces and Responsibilities

### Frontend & BFF (`apps/web`)
- **Implemented (Sessions 1–5):**
  - Next.js 15 App Router workspace with React 19, Tailwind CSS v4, and ESLint 9 flat config.
  - Server-only environment helper ([`server-env.ts`](../apps/web/src/lib/server-env.ts)) failing closed in `production` (no `localhost`, TTL, or secret defaults) and strictly validating `BACKEND_API_URL`, `APP_ORIGIN`, `JWT_ACCESS_TTL` (identical duration parser to API), `APP_TIMEZONE`, `BFF_CLIENT_IP_SECRET`, `LOGIN_RATE_LIMIT_HMAC_SECRET` (distinct >= 32-char secrets), and `TRUST_PROXY_HOPS` without exposing secrets via `NEXT_PUBLIC_*`. Non-loopback production URLs require `https://`; local `production`-mode `next start` against loopback HTTP requires explicit `ALLOW_LOOPBACK_HTTP_IN_PRODUCTION=true`.
  - Per-instance BFF login IP pre-check ([`rate-limit-bff.ts`](../apps/web/src/lib/rate-limit-bff.ts)) resolving client IP from Vercel edge headers when `VERCEL=1` or right-to-left behind documented `TRUST_PROXY_HOPS` hops (`0` default ignores arbitrary `X-Forwarded-For` / `X-Real-IP` headers), paired with HMAC-signed `x-bff-client-ip` / `x-bff-timestamp` forwarding headers ([`bff.ts`](../apps/web/src/lib/bff.ts)).
  - Explicit same-origin BFF route handlers (no wildcard proxy):
    - `POST /api/auth/login`
    - `GET /api/auth/me`
    - `POST /api/auth/logout`
    - `GET /api/dashboard/summary`
    - `GET /api/jobs` (allowlisted search/filter/sort/pagination params), `POST /api/jobs`
    - `POST /api/jobs/bulk-assign`
    - `GET /api/my-jobs`
    - `GET /api/jobs/[id]`, `PATCH /api/jobs/[id]`
    - `PATCH /api/jobs/[id]/status`
    - `POST /api/jobs/[id]/archive`, `POST /api/jobs/[id]/restore`
    - `GET /api/technicians`
    - `POST /api/jobs/[id]/assignments`
    - `PATCH /api/jobs/[id]/assignments/[assignmentId]`, `DELETE /api/jobs/[id]/assignments/[assignmentId]`
    - `GET /api/jobs/[id]/parts`, `POST /api/jobs/[id]/parts`
    - `POST /api/jobs/[id]/notes`
    - `GET /api/jobs/[id]/events`
    - `GET /api/reports/daily-dispatch.csv` (streams raw UTF-8 CSV bytes with `Content-Disposition` and `Cache-Control: no-store`)
    - `GET /api/late-alerts`, `POST /api/late-alerts/[jobId]/dismiss`
  - UI screens: `/`, `/login`, `(app)/dashboard` (`DispatcherDashboardClient` KPI cards, status breakdown, technician workload, 14-day completion chart, CSV export, and late-alert summary for dispatchers; private `TechnicianDashboardClient` for technicians), `/jobs` & `/bulk-dispatch` (`JobsListClient` with debounced search, status/priority/technician/date-range filters, sorting, pagination, multi-page selection up to 50 eligible jobs, confirmation dialog, per-job outcomes, `AssignmentModal`, and `DailyCsvExportControl`), `/alerts` (`LateAlertsClient` with overdue indicators and versioned dismissal), `/my-jobs` (technician-scoped active non-archived assigned jobs), `/technicians` (dispatcher-only active technician directory), `/jobs/new`, `/jobs/[id]` (`JobDetailClient` with `JobLifecyclePanel`, `JobPartsPanel`, `JobNotesPanel`, `JobTimelinePanel`, and `AssignmentModal`), `/jobs/[id]/edit`, and role-aware `AppShell` navigation with live dispatcher late-alert count badge (`mount`, route change, window `focus` / `visibilitychange`, and post-mutation custom events).
- **Implemented (Session 6):**
  - Expanded [`apps/api/prisma/seed.ts`](../apps/api/prisma/seed.ts) + [`demo-dataset.ts`](../apps/api/prisma/demo-dataset.ts) with deterministic UUIDv5 IDs (`seedUuid`), `APP_TIMEZONE` relative scheduling via [`timezone.util.ts`](../apps/api/src/common/utils/timezone.util.ts), 1 dispatcher + 5+ technicians (`SEED_ADDITIONAL_TECHNICIANS`), 37 fictional jobs covering all lifecycle states, 14-day completion history with zero-value buckets, active/dismissed/re-alerted late alerts, parts, notes, atomic per-job event sequence writes, non-overlapping schedule validation, idempotency, and production target-DB safeguards (`ALLOW_PRODUCTION_SEED=true` + `SEED_TARGET_DATABASE` + live `current_database()` confirmation).
  - Updated [`main.ts`](../apps/api/src/main.ts) and [`env.config.ts`](../apps/api/src/common/config/env.config.ts) (`resolveApiPort`, `parseTcpPort`) to prefer hosting-provided `PORT` over `API_PORT` (default `3001`) and explicitly bind `0.0.0.0`.

### Backend (`apps/api`)
- **Implemented (Sessions 1–5):**
  - NestJS 11 bootstrap ([`main.ts`](../apps/api/src/main.ts)) + [`proxy-trust.ts`](../apps/api/src/common/config/proxy-trust.ts) configuring global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), disabling `x-powered-by`, **emitting no browser CORS headers**, and setting Express `trust proxy` explicitly to `false` (default `TRUST_PROXY_HOPS=0`), a bounded hop integer (`1..10`), or a `net.BlockList` CIDR/IP predicate (`TRUST_PROXY_CIDRS` with `::ffff:` IPv4 normalization)—never `app.set('trust proxy', true)`.
  - Global `AllExceptionsFilter` ([`all-exceptions.filter.ts`](../apps/api/src/common/filters/all-exceptions.filter.ts)) emitting `x-request-id` correlation headers, mapping `HttpException` and Prisma error codes (`P2002` -> `409`, `P2003` -> `400`, `P2025` -> `404`), and logging sanitised structured JSON (`statusCode`, `method`, `path`, safe error class/code) without leaking raw `exception.message`, DB URLs, or bearer tokens.
  - Global `ConfigModule` ([`env.config.ts`](../apps/api/src/common/config/env.config.ts)) failing closed in `production` (requiring `DATABASE_URL`, `APP_ORIGIN`, `APP_TIMEZONE`, `JWT_ACCESS_TTL`, `JWT_ACCESS_SECRET`, `BFF_CLIENT_IP_SECRET`, and `LOGIN_RATE_LIMIT_HMAC_SECRET` with distinct >= 32-char secrets and explicit proxy-trust validation), paired with [`timezone.util.ts`](../apps/api/src/common/utils/timezone.util.ts) for strict calendar-date validation and DST-safe `APP_TIMEZONE` midnight-to-UTC conversions.
  - `PrismaModule`, `HealthModule` (`@Public()` `GET /health`), `UsersModule` (`GET /technicians`), `AuthModule` (`POST /auth/login` protected by PostgreSQL-backed `LoginRateLimitGuard`, `GET /auth/me`, `POST /auth/logout`), `EventsModule` (`POST /jobs/:jobId/notes`, `GET /jobs/:jobId/events`, `JobEventService`), `SchedulingModule` (shared 10-step `FOR UPDATE` locking & half-open overlap engine), `JobsModule` (`POST /jobs`, server-searched/filtered/sorted `GET /jobs`, `GET /jobs/my`, `GET /jobs/:id`, `PATCH /jobs/:id`, `PATCH /jobs/:id/status`, `POST /jobs/:id/archive`, `POST /jobs/:id/restore`), `AssignmentsModule` (`POST /jobs/:jobId/assignments`, `PATCH /jobs/:jobId/assignments/:assignmentId`, `DELETE /jobs/:jobId/assignments/:assignmentId`, and `BulkAssignmentsController` `POST /jobs/bulk-assign`), `PartsModule` (`POST /jobs/:jobId/parts`, `GET /jobs/:jobId/parts`), `LateAlertsModule` (`GET /late-alerts`, `POST /late-alerts/:jobId/dismiss`, plus shared `countActiveLateAlerts`), `DashboardModule` (`GET /dashboard/summary`), and `ReportsModule` (`GET /reports/daily-dispatch.csv` + [`csv.util.ts`](../apps/api/src/reports/csv.util.ts)).
  - Global `JwtAuthGuard` (all routes authenticated unless marked `@Public()`) and `RolesGuard` (`@Roles(...)`), plus shared [`job-access.helper.ts`](../apps/api/src/jobs/job-access.helper.ts) enforcing active-assignment `404` concealment for technicians.
- **Implemented (Session 6):**
  - Added [`render.yaml`](../render.yaml) (Render Free web service in `singapore`), [`.github/workflows/migrate-production.yml`](../.github/workflows/migrate-production.yml) (`workflow_dispatch` manual migration runner with target verification and trigger/index checks), and [`docs/deployment.md`](deployment.md).
  - Deployed to Render (`https://field-dispatch-service.onrender.com`), Vercel (`https://field-dispatch-service.vercel.app`), and Neon PostgreSQL `neondb` (AWS `ap-southeast-1`, direct non-`-pooler` endpoint), migrated, seeded, and verified end-to-end.

### Database (`PostgreSQL`)
- **Implemented (Sessions 1–4):**
  - Docker Compose `postgres:17-alpine` with persistent volume `field_service_dispatch_postgres_data`.
  - Four applied migrations (`20261201000000_init`, `20261201010000_strengthen_constraints_and_indexes`, `20261201020000_add_login_rate_limits`, `20261201030000_add_job_event_sequence`) and non-destructive, production-guarded demo user seed ([`seed.ts`](../apps/api/prisma/seed.ts)).
  - Isolated test DB harness ([`test-db.ts`](../apps/api/test/helpers/test-db.ts)) requiring `_test` DB names, exact remote hostname allowlisting (`ALLOW_REMOTE_TEST_DB=true` + `TEST_DATABASE_ALLOWED_HOSTS`, no wildcards or production host patterns), `NODE_ENV !== 'production'`, live PostgreSQL identity & least-privilege role verification (`current_database()`, `current_user`, `!rolsuper`, `!rolcreatedb`, `!rolcreaterole`, `!pg_is_in_recovery()` while tolerating pooler/NAT `inet_server_addr()` differences), plus external local provisioning script [`provision-local-test-db.ts`](../apps/api/prisma/provision-local-test-db.ts).

---

## 3. Communication & Runtime Environments

| Piece | Local Development | Hosted Deployment | Communication |
|---|---|---|---|
| `apps/web` | `http://localhost:3000` (`pnpm dev:web`) | Vercel (`https://field-dispatch-service.vercel.app`) | Browser UI + same-origin BFF `/api/*` routes |
| `apps/api` | `http://localhost:3001` (`pnpm dev:api`) | Render Web Service (`singapore`, `https://field-dispatch-service.onrender.com`, `0.0.0.0:$PORT`) | Server-to-server REST/JSON; browser CORS disabled (no `Access-Control-Allow-Origin`) |
| PostgreSQL | Docker Compose `postgres:17-alpine` (`5433` locally) | Neon Managed PostgreSQL 17 (`ap-southeast-1`, `neondb`, direct TLS endpoint) | Session-compatible TCP/TLS via `DATABASE_URL` from `apps/api` only |

---

## 4. Implemented Authentication, BFF & Authorization Architecture

Because Vercel (`apps/web`) and Render (`apps/api`) sit on separate domains, cross-site third-party cookies are fragile and `localStorage` tokens expose credentials to XSS. Sessions 2–2.2 implement and harden the same-origin Next.js BFF boundary:

### A. Login, Cookie Issuance & Three-Layer Rate Limiting
1. Browser submits email/password to `POST /api/auth/login` on `apps/web`.
2. BFF ([`bff.ts`](../apps/web/src/lib/bff.ts)) enforces fail-closed server env (`validateWebServerEnv()`) and verifies same-origin (`Origin` header, or `Referer` fallback, must exactly match `APP_ORIGIN`; otherwise returns `403`).
3. BFF ([`rate-limit-bff.ts`](../apps/web/src/lib/rate-limit-bff.ts)) resolves client IP from Vercel edge headers (`x-vercel-forwarded-for` / `x-real-ip` when `VERCEL=1`, per Vercel header docs) or right-to-left behind `TRUST_PROXY_HOPS` (`0` default ignores arbitrary `X-Forwarded-For`), runs a **Layer 1 per-instance in-memory check** (`5 req / 60s`), signs `x-bff-client-ip` + `x-bff-timestamp` (<= 30s skew) using **`BFF_CLIENT_IP_SECRET`** (`HMAC-SHA256`), and forwards `{ email, password }` server-to-server to NestJS `POST /auth/login` (`cache: 'no-store'`).
4. NestJS [`LoginRateLimitGuard`](../apps/api/src/auth/guards/login-rate-limit.guard.ts) verifies the signed BFF client IP (`timingSafeEqual` on hex HMAC-SHA256 digests + strict IP syntax check). If absent or invalid, it falls back strictly to Express `req.ip || req.socket?.remoteAddress || 'unknown'`, governed by `TRUST_PROXY_HOPS` (default `0` -> `trust proxy = false`) or `TRUST_PROXY_CIDRS`. Arbitrary `X-Forwarded-For` headers never override a verified BFF identity and are ignored when proxy trust is disabled.
5. [`LoginRateLimitService`](../apps/api/src/auth/login-rate-limit.service.ts) enforces **Layer 2 authoritative shared PostgreSQL rate limiting** (`login_rate_limits`):
   - Hashes `ip:<clientIp>` and `acct:<normalizedEmail>` using **`LOGIN_RATE_LIMIT_HMAC_SECRET`** (dedicated key separate from `JWT_ACCESS_SECRET` and `BFF_CLIENT_IP_SECRET`; rotating the secret invalidates existing temporary buckets cleanly without altering user tables).
   - Executes atomic `INSERT ... ON CONFLICT DO UPDATE` enforcing **5 attempts / 60s** per IP and per account across scaled API instances without Redis, setting `Retry-After` on `429 Too Many Requests`.
6. **Layer 3 provider/edge protection (Deployment-specific):** Vercel Edge Firewall and Render's reverse proxy provide infrastructure-level edge throttling ahead of application containers. Note: Render routes traffic through its internal reverse proxy and appends visitor IPs to `X-Forwarded-For`, whereas Render does not publish immutable static internal proxy IP ranges for all plans—exact `TRUST_PROXY_HOPS` / `TRUST_PROXY_CIDRS` values on Render vs. direct access must be verified against the active deployment topology before enabling proxy trust on NestJS.
7. `AuthService` normalizes email (`trim().toLowerCase()`), verifies Argon2id hash (running a dummy Argon2id verify on unknown emails to equalize timing), checks `isActive === true`, and rejects invalid/unknown/inactive credentials uniformly with HTTP `401`.
8. NestJS returns `{ accessToken, user }` (`sub` claim only, `15m` TTL, `HS256`, `iss`, `aud`).
9. BFF strips `accessToken` from the browser response JSON (`{ user }` only) and writes `fsd_access_token` as **`HttpOnly`**, **`Secure`** (when `NODE_ENV === 'production'`), **`SameSite=Lax`**, **`Path=/`**, `maxAge` aligned identically with validated `JWT_ACCESS_TTL`.
10. **Direct API Security Boundary:** NestJS emits **no** `Access-Control-Allow-Origin` headers, blocking cross-origin browser JS calls (`fetch`/`XHR`). Non-browser callers reaching the API URL directly can only invoke `@Public()` routes (`GET /health`, PostgreSQL-rate-limited `POST /auth/login`) or present valid `Authorization: Bearer` tokens verified via global `JwtAuthGuard` + `RolesGuard`.

### E. Mandatory Production Secrets Contract
Production startup fails closed in both API ([`env.config.ts`](../apps/api/src/common/config/env.config.ts)) and BFF ([`server-env.ts`](../apps/web/src/lib/server-env.ts)) unless all required values are configured without placeholders or secret reuse (`>= 32` chars per secret):
- **Shared across BFF & API:** `APP_ORIGIN`, `JWT_ACCESS_TTL`, `APP_TIMEZONE`, `BFF_CLIENT_IP_SECRET`, `LOGIN_RATE_LIMIT_HMAC_SECRET`
- **API-only:** `DATABASE_URL`, `JWT_ACCESS_SECRET`, optional `TRUST_PROXY_HOPS` (default `0`) / `TRUST_PROXY_CIDRS` (mutually exclusive)
- **BFF-only:** `BACKEND_API_URL` (server-side only; never `NEXT_PUBLIC_`)

### B. Authenticated Request & JWT Validation Flow
1. Browser calls same-origin `/api/...` (sending `fsd_access_token` cookie automatically) or loads SSR pages (`getCurrentUser()` reads `cookies()`).
2. Mutating BFF routes (`POST`, `PATCH`) enforce exact `Origin`/`Referer` verification against `APP_ORIGIN`.
3. BFF reads `fsd_access_token` server-side and forwards `Authorization: Bearer <token>` to NestJS `BACKEND_API_URL` (`cache: 'no-store'`).
4. Global `JwtAuthGuard` requires a valid JWT on every route lacking `@Public()`.
5. `JwtStrategy.validate(payload)` verifies signature/expiry/`iss`/`aud`, then reloads the user from PostgreSQL (`UsersService.findActiveById(payload.sub)`). If deleted or `isActive === false`, access is rejected immediately with `401`, and authorization uses the **current database `role`** rather than trusting stale token claims.
6. Global `RolesGuard` checks `@Roles(...)`; e.g., `POST /jobs`, `PATCH /jobs/:id`, `POST /jobs/:id/archive`, `POST /jobs/:id/restore` require `UserRole.DISPATCHER` (`403` for technicians).

### C. Logout & Stateless Token Trade-Off
- `POST /api/auth/logout` verifies same-origin, notifies `POST /auth/logout` (`204`), and clears `fsd_access_token` (`maxAge: 0`, `path: '/'`, `httpOnly`, `sameSite: 'lax'`, `secure` in prod).
- *Trade-off:* Because JWT verification is stateless (aside from user active-status lookup), a raw bearer token copied before logout remains valid until its `15m` `exp` expires unless token revocation storage is added later.

### D. Technician Resource Scoping & "My Jobs" Data Flow
- `GET /jobs`:
  - `DISPATCHER`: queries all non-archived jobs (`archivedAt: null`), or all jobs when `?includeArchived=true`, ordered deterministically (`scheduledStartAt ASC, createdAt ASC, id ASC`) with database-side `skip`/`take` and `count`.
  - `TECHNICIAN`: queries **only** jobs having an active `JobAssignment` (`technicianId: actor.id, unassignedAt: null`), preserving Session 2 assigned-archived visibility. Rejects `?includeArchived` with `403` and unknown query params like `?technicianId` with `400`.
- `GET /jobs/my` (`TECHNICIAN` only, proxied by Next.js `GET /api/my-jobs` for `/my-jobs`):
  - Queries **only** non-archived jobs (`archivedAt: null`) with an active `JobAssignment` (`technicianId: actor.id, unassignedAt: null`), ordered deterministically and paginated in PostgreSQL. Rejects `DISPATCHER` (`403`) and tampered query parameters such as `technicianId` or `includeArchived` (`400`).
- `GET /jobs/:id`:
  - `DISPATCHER`: returns any job or `404`.
  - `TECHNICIAN`: returns the job only if actively assigned to `actor.id`; otherwise returns **`404 Not Found`** so existence of unassigned jobs is never disclosed.
- Browser navigation: `TECHNICIAN` requests to `/jobs` redirect to `/my-jobs`; `DISPATCHER` requests to `/my-jobs` redirect to `/jobs`; `/technicians` is restricted to `DISPATCHER` (`GET /technicians` guarded by `@Roles(UserRole.DISPATCHER)`).

---

## 5. Job CRUD, Assignment & Scheduling Lifecycle (Implemented in Sessions 2–3)

1. **Create (`POST /jobs`):** `DISPATCHER` submits customer/site/description/priority/scheduledStartAt/duration; server forces `status = UNASSIGNED`, `scheduleVersion = 1`, `createdById = actor.id`, and writes `Job` + `JOB_CREATED` `JobEvent` inside one `prisma.$transaction`.
2. **Update (`PATCH /jobs/:id`):** `DISPATCHER` updates allowed fields inside `prisma.$transaction` (`10s` timeout) after acquiring a row-level **`SELECT "id" FROM "jobs" WHERE "id" = ANY($1::uuid[]) ORDER BY "id" ASC FOR UPDATE`** lock and verifying optional `expectedUpdatedAt` (`409 Conflict` if stale). `forbidNonWhitelisted` rejects execution/lifecycle fields.
   - Non-archived **`COMPLETED` jobs** permit descriptive corrections (`customerName`, `siteAddress`, `description`, `priority`) while rejecting `scheduledStartAt` or `estimatedDurationMinutes` changes with `409 Conflict`.
   - Archived jobs cannot be edited (`409 Conflict`).
   - Descriptive-only edits and unassigned jobs skip technician locks and overlap validation.
   - On non-completed assigned jobs, when `scheduledStartAt` UTC instant or `estimatedDurationMinutes` changes, `JobsService.update()` locks all active assigned technician `users` rows in ascending UUID order, re-reads active assignments, and calls `SchedulingService.assertNoScheduleConflicts()` against all other active non-archived non-completed jobs before updating and incrementing `scheduleVersion` by 1.
3. **Archive / Restore (`POST /jobs/:id/archive`, `POST /jobs/:id/restore`):** Acquires row-level `FOR UPDATE` lock on the job (`10s` timeout). On `restore`, if the job is non-completed and has active assignments, locks those technician rows in sorted UUID order and rejects (`409 Conflict`) if restoring would conflict with bookings created while the job was archived.
4. **Assign / Unassign / Reassign (`AssignmentsModule` -> `POST /jobs/:jobId/assignments`, `DELETE /jobs/:jobId/assignments/:assignmentId`, `PATCH /jobs/:jobId/assignments/:assignmentId`):** `DISPATCHER`-only endpoints using `SchedulingService` inside `prisma.$transaction` (`JOB_MUTATION_TX_OPTIONS`) following the 10-step protocol below. `scheduleVersion` never increments on assignment-only changes.

---

## 6. Scheduling Concurrency Protocol (Implemented in Session 3)

Each job defines a half-open scheduled window **`[start, end)`** where `end = scheduled_start_at + estimated_duration_minutes`, overlapping iff `existingStart < newEnd && existingEnd > newStart` (adjacent back-to-back jobs allowed; UTC instants passed explicitly as ISO strings cast to `::timestamptz` to eliminate DB session timezone drift).

Every operation altering technician assignments or assigned job schedules executes inside `prisma.$transaction` (`READ COMMITTED`, `10_000 ms` timeout) in [`SchedulingService`](../apps/api/src/scheduling/scheduling.service.ts), [`AssignmentsService`](../apps/api/src/assignments/assignments.service.ts), and [`JobsService`](../apps/api/src/jobs/jobs.service.ts) using the deterministic 10-step sorted-UUID `SELECT ... FOR UPDATE` protocol:
1. Begin interactive transaction (`JOB_MUTATION_TX_OPTIONS`).
2. Normalize, deduplicate, and sort target job UUIDs lexicographically.
3. Acquire `FOR UPDATE` row locks on target `jobs` rows (`ORDER BY "id" ASC FOR UPDATE`; `404` if missing).
4. Reload the locked job and validate state (`archivedAt === null`, `status !== COMPLETED`, optional `expectedUpdatedAt`).
5. Reload active assignments (`unassignedAt IS NULL`) and validate target assignment existence/active state (`404` missing/wrong job, `409` already unassigned).
6. Collect affected technician IDs (union of currently active technicians, new/replacement technician, and/or previous technician), normalize, deduplicate, and sort lexicographically.
7. Acquire `FOR UPDATE` row locks on affected `users` rows (`ORDER BY "id" ASC FOR UPDATE`). Validate new/replacement technician existence (`404`), `role === TECHNICIAN` (`400`), and `isActive === true` (`409`).
8. Re-read active assignments for the target job (blocking duplicate active `(jobId, technicianId)` with `409` and checking last-technician `EN_ROUTE`/`ON_SITE` constraints) and run the half-open overlap query across other active (`unassigned_at IS NULL`), non-archived (`archived_at IS NULL`), non-completed (`status <> 'COMPLETED'`) jobs for each candidate/rescheduled technician, rejecting overlaps with structured `409 Conflict` (`code: 'SCHEDULING_CONFLICT'`) identifying technician, conflicting job ID, customer, and formatted window.
9. Apply assignment soft-unassignments/creations, job status transitions (`UNASSIGNED <-> ASSIGNED`; preserved on `EN_ROUTE`/`ON_SITE` additions and reassignments), `scheduleVersion` bumps (schedule edits only), and immutable `JobEvent` inserts (`TECHNICIAN_ASSIGNED`, `TECHNICIAN_UNASSIGNED`, `JOB_UPDATED`) in the same transaction through [`JobEventService`](../apps/api/src/events/job-event.service.ts), allocating strictly monotonic per-job `eventSequence` values (`jobs.last_event_sequence` + 1). All seven event-producing service paths (`JobsService` create/update/archive/restore and `AssignmentsService` assign/unassign/reassign) share `JobEventService` so multi-event transactions such as atomic reassignment (`TECHNICIAN_UNASSIGNED` then `TECHNICIAN_ASSIGNED`) receive guaranteed consecutive sequences.
10. Reload and return the committed `JobResponseDto` (including `assignmentId`) and commit.

---

## 7. Job Lifecycle, Parts & Immutable Timeline (Implemented in Sessions 3–4)

```text
UNASSIGNED ──▶ ASSIGNED ──▶ EN_ROUTE ──▶ ON_SITE ──▶ COMPLETED
```

- **Implemented (Session 3):**
  - Assigning the first technician to `UNASSIGNED` transitions `UNASSIGNED -> ASSIGNED`; adding more technicians preserves `ASSIGNED`, `EN_ROUTE`, or `ON_SITE`.
  - Dispatcher-only last-technician unassignment: `ASSIGNED` reverts to `UNASSIGNED`; `EN_ROUTE` / `ON_SITE` rejects last-technician removal (`409 Conflict`) until replaced atomically via `PATCH /jobs/:jobId/assignments/:assignmentId`; `COMPLETED` and archived jobs reject all assignment mutations (`409`).
- **Implemented (Session 4):**
  - **Lifecycle State Machine (`PATCH /jobs/:id/status`):** `TECHNICIAN`-only (`403` for dispatchers) forward-only transitions `ASSIGNED -> EN_ROUTE` (`STATUS_CHANGED`), `EN_ROUTE -> ON_SITE` (`STATUS_CHANGED`), and `ON_SITE -> COMPLETED` (`JOB_COMPLETED`). Requires active technician assignment (`404` concealment otherwise), non-archived job (`409`), and exact `expectedUpdatedAt` match (`409` if stale). Rejects skipped, backward, same-state, `UNASSIGNED`, and terminal `COMPLETED` transitions (`409`).
  - **Completion Gate & Scheduling Consistency:** Completing (`ON_SITE -> COMPLETED`) acquires the `jobs` `FOR UPDATE` lock first, locks all actively assigned technician `users` rows in sorted UUID order (`SchedulingService.lockTechnicianRowsForUpdate`), re-reads active assignments, requires non-empty `completionNote` (`1..4000` chars, `400`) and `>= 1` persisted `PartUsage` row (`409`), stamps `completedAt` via PostgreSQL `clock_timestamp()`, and commits `JOB_COMPLETED` in the same transaction so overlapping availability checks immediately observe completion without partial state races.
  - **Parts Used (`POST /jobs/:jobId/parts`, `GET /jobs/:jobId/parts`):** Actively assigned technicians record parts (`partName` `1..200` chars, positive `DECIMAL(10,2)` `0.01..99999999.99` parsed via `Prisma.Decimal`) on `ASSIGNED`/`EN_ROUTE`/`ON_SITE` non-archived jobs, atomically writing `PartUsage` and `PART_RECORDED` (`partUsageId`, `partName`, canonical `quantity`) via `JobEventService`. Dispatchers have read-only access (`GET`); unauthorized technicians receive `404`. `GET /jobs/:jobId/parts` orders newest first (`createdAt DESC, id DESC`) with bounded pagination (default `25`, max `100`) so newly added parts appear immediately on Page 1 alongside incremental "Load older parts" browsing.
  - **Immutable Notes & Timeline (`POST /jobs/:jobId/notes`, `GET /jobs/:jobId/events`):** Dispatchers (any non-archived job) and actively assigned technicians (assigned non-archived jobs, `404` otherwise) append `NOTE_ADDED` events (`1..4000` chars), permitted on non-archived `COMPLETED` jobs as supplemental context without altering terminal status. `GET /jobs/:jobId/events` enforces `404` technician concealment, returns bounded paginated history (default `25`, max `100`, optional `eventType` filter) ordered authoritatively by `eventSequence DESC` with safe actor fields (`id`, `name`), and sanitizes every `metadata` payload through [`sanitizeEventMetadata`](../apps/api/src/events/event-metadata.sanitizer.ts) (strict event-type-specific allowlist and nested validation) before serializing API responses.

### Endpoint Authorization Matrix (Sessions 2–5)

| Endpoint | Dispatcher | Assigned Active Tech | Unassigned / Other Tech |
|---|---|---|---|
| `POST /jobs`, `PATCH /jobs/:id`, `POST /jobs/:id/archive`, `POST /jobs/:id/restore` | Allow | `403` | `403` |
| `GET /jobs`, `GET /jobs/:id` | Allow (all + filters/search/sort) | Allow (assigned; `403` `includeArchived`, `400` `technicianId`) | `404` on `:id` |
| `GET /jobs/my` | `403` | Allow (active non-archived) | Allow (active non-archived) |
| `GET /technicians`, `POST/PATCH/DELETE /jobs/:jobId/assignments*`, `POST /jobs/bulk-assign` | Allow | `403` | `403` |
| `PATCH /jobs/:id/status` | `403` | Allow (`ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`) | `404` |
| `POST /jobs/:jobId/parts` | `403` | Allow (`ASSIGNED`/`EN_ROUTE`/`ON_SITE`, non-archived) | `404` |
| `GET /jobs/:jobId/parts` | Allow | Allow | `404` |
| `POST /jobs/:jobId/notes` | Allow (non-archived) | Allow (non-archived) | `404` |
| `GET /jobs/:jobId/events` | Allow | Allow | `404` |
| `GET /dashboard/summary`, `GET /reports/daily-dispatch.csv`, `GET /late-alerts`, `POST /late-alerts/:jobId/dismiss` | Allow | `403` | `403` |

---

## 8. Operations Analytics, Bulk Dispatch, CSV Export & Late Alerts (Implemented in Session 5)

1. **Server-Side Search, Filters & Sort (`GET /jobs`):** Combines Prisma `where` predicates for case-insensitive text search (`customerName`, `siteAddress`, `workDescription`) + exact UUID lookup, `JobStatus`, `JobPriority`, active technician assignments (`unassignedAt: null`), `APP_TIMEZONE` half-open UTC date bounds `[startUtc, nextDayStartUtc)`, `includeArchived` (dispatcher-only), and allowlisted sorting (`scheduledStartAt`, `customerName`, `createdAt`, `updatedAt`) with deterministic `id ASC` tie-breakers. Technicians are blocked from `includeArchived` (`403`) and `technicianId` (`400`).
2. **Dispatcher Dashboard Aggregation (`GET /dashboard/summary`):** Executes database-side `groupBy`, `LEFT JOIN` workload aggregation across active `TECHNICIAN` users (`COUNT(DISTINCT j.id)` excluding archived/completed jobs and omitting emails/hashes), `AT TIME ZONE APP_TIMEZONE` 14-day completion aggregation over `completed_at` within a half-open UTC window derived from PostgreSQL `clock_timestamp()`, and shared `LateAlertsService.countActiveLateAlerts()` without loading raw jobs into memory. Technician `/dashboard` renders a private `TechnicianDashboardClient` backed exclusively by `/api/my-jobs`.
3. **Partial-Success Bulk Assignment (`POST /jobs/bulk-assign`):** Validates 1–50 unique job UUIDs and target technician eligibility (`404`/`400`/`409`) up front, then processes each job sequentially through `AssignmentsService.assign()` inside its own 10-step `FOR UPDATE` transaction so earlier committed assignments immediately protect subsequent jobs against double-booking while failed jobs report individual machine-readable codes (`SCHEDULE_CONFLICT`, `ALREADY_ASSIGNED`, `JOB_ARCHIVED`, `JOB_COMPLETED`, `JOB_NOT_FOUND`) without rolling back prior successes. Unexpected infrastructure failures still propagate as `500`.
4. **Daily Dispatch CSV Export (`GET /reports/daily-dispatch.csv`):** Queries non-archived jobs (including `COMPLETED` jobs) scheduled within `[date 00:00, nextDate 00:00)` in `APP_TIMEZONE` (defaulting to today's business-local date via `clock_timestamp()`), serializes 10 RFC 4180 UTF-8 columns (`\r\n` line endings, proper quote escaping), neutralizes formula-trigger prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n` including after leading whitespace) on text fields without modifying numeric duration values, and streams raw bytes via `/api/reports/daily-dispatch.csv` with `Cache-Control: no-store` and `Content-Disposition: attachment`.
5. **Running-Late Alerts & Versioned Dismissal (`GET /late-alerts`, `POST /late-alerts/:jobId/dismiss`):** Uses PostgreSQL `clock_timestamp() >= scheduled_start_at + estimated_duration_minutes * INTERVAL '1 minute'` for non-archived, non-completed jobs joined against `late_alert_dismissals` on `(job_id, schedule_version)`, ordered most-overdue first (`scheduledEndAt ASC, scheduledStartAt ASC, id ASC`). Dismissal locks the job row via `SchedulingService.lockJobRowsForUpdate()`, validates eligibility and exact `scheduleVersion` (`409 STALE_SCHEDULE_VERSION` on mismatch), and executes `INSERT ... ON CONFLICT ("job_id", "schedule_version") DO NOTHING` with `clock_timestamp()` so concurrent/repeated dismissals never overwrite historical rows while schedule-version bumps cleanly surface new alerts.

---

## 9. Business Timezone Strategy

- `APP_TIMEZONE` (`Asia/Kolkata`) is validated at startup; UTC instants are stored in `TIMESTAMPTZ(6)`.
- Job scheduled windows, search date ranges (`scheduledDateFrom`/`scheduledDateTo`), dashboard `completedToday` + 14-day completion chart buckets, daily CSV export boundaries/timestamps, assignment timestamps, parts timestamps, and timeline/note timestamps use `APP_TIMEZONE`, while all overlap and late-alert comparisons execute in UTC instants against PostgreSQL `clock_timestamp()`.

---

## 10. Scope Intentionally Excluded

- Microservices, Redis, BullMQ, Kafka, Kubernetes.
- Public user registration.
- Automatic migration or automatic seeding on production API startup.

---

## 11. Deployment Topology, Runtime Configuration & Free-Tier Operations (Session 6)

- **Hosting Topology & Regions:**
  - **Frontend + Same-Origin BFF (`apps/web`):** Vercel (Root Directory `apps/web`, Node.js 22). Server-side Route Handlers forward authenticated requests over HTTPS to `BACKEND_API_URL` (`cache: 'no-store'`) and set `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` cookies.
  - **Backend API (`apps/api`):** Render Free Web Service (`singapore` region, close to `Asia/Kolkata` users; repository root as service root directory so `pnpm-workspace.yaml` and `pnpm-lock.yaml` resolve cleanly). `main.ts` binds `0.0.0.0` on `PORT` (falling back to `API_PORT` / `3001` locally).
  - **Managed PostgreSQL:** Neon (PostgreSQL 17, direct session-compatible TLS endpoint) or Supabase (Session Pooler port `5432`), provisioned in the closest available region (`ap-south-1` / `ap-southeast-1`) with `sslmode=require`.
- **Database Connection Strategy:** Using a session-compatible `DATABASE_URL` preserves `SELECT ... FOR UPDATE` row locks, interactive `prisma.$transaction` calls, and `prisma migrate deploy` on Prisma 6.19.3 without requiring transaction-pooler workarounds or extra `directUrl` configuration.
- **Build, Start & Health Check:**
  - Render Build: `corepack enable && corepack prepare pnpm@10.6.5 --activate && pnpm install --frozen-lockfile && pnpm prisma:generate && pnpm --filter api build`
  - Render Start: `pnpm --filter api start:prod`
  - Health Check: `GET /health` (`SELECT 1` -> `200 OK` connected / `503 Service Unavailable` disconnected)
- **Migrations & Demo Seeding Separation:**
  - Committed migrations apply explicitly via `.github/workflows/migrate-production.yml` (`workflow_dispatch` on `main`, `environment: production`) or a trusted local CLI running `prisma migrate deploy`.
  - Demo seeding executes explicitly via `apps/api/prisma/seed.ts` requiring `NODE_ENV=production`, `ALLOW_PRODUCTION_SEED=true`, and exact `SEED_TARGET_DATABASE` match against live `current_database()`.
- **Free-Tier Operational Considerations:**
  - Render Free instances sleep after 15 minutes of inactivity (~50s cold-start latency on first wakeup) and share a 750-hour monthly compute cap.
  - Neon free computes auto-suspend after brief inactivity; Supabase free projects pause after 7 days of inactivity.
  - Preview deployments on Vercel must remain isolated from production `APP_ORIGIN` and API secrets.
  - See [`docs/deployment.md`](deployment.md) for the complete operational runbook.
