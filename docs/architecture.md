# Architecture

> **Status key:** Throughout this document, **Implemented (Sessions 1–2.1)** describes components built and verified in code, while **Planned (Sessions 3–6)** describes the designed architecture for upcoming sessions.

---

## 1. System Overview

Field Service Dispatch is structured as a **TypeScript modular monolith** inside a `pnpm` workspace monorepo. It coordinates ~12 field technicians across plumbing, HVAC, and appliance repair jobs with two roles (`DISPATCHER` and `TECHNICIAN`).

```text
field-service-dispatch/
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
- **Implemented (Sessions 1–2.1):**
  - Next.js 15 App Router workspace with React 19, Tailwind CSS v4, and ESLint 9 flat config.
  - Server-only environment helper ([`server-env.ts`](../apps/web/src/lib/server-env.ts)) validating `BACKEND_API_URL`, `APP_ORIGIN`, `JWT_ACCESS_TTL`, `BFF_CLIENT_IP_SECRET`, and `APP_TIMEZONE` (HTTPS required for non-loopback `production` URLs; pathless origin check on `APP_ORIGIN`) without exposing secrets via `NEXT_PUBLIC_*`.
  - Per-instance BFF login IP pre-check ([`rate-limit-bff.ts`](../apps/web/src/lib/rate-limit-bff.ts)) and HMAC-signed client-IP forwarding headers ([`bff.ts`](../apps/web/src/lib/bff.ts)) so trusted BFF callers forward verified client IPs to the API while forged `X-Forwarded-For` headers are ignored.
  - Explicit same-origin BFF route handlers (no wildcard proxy):
    - `POST /api/auth/login`
    - `GET /api/auth/me`
    - `POST /api/auth/logout`
    - `GET /api/jobs`, `POST /api/jobs`
    - `GET /api/jobs/[id]`, `PATCH /api/jobs/[id]`
    - `POST /api/jobs/[id]/archive`, `POST /api/jobs/[id]/restore`
  - UI screens: `/`, `/login`, `(app)/dashboard`, `/jobs` (server-paginated list with dispatcher archive toggle), `/jobs/new`, `/jobs/[id]`, `/jobs/[id]/edit` (supporting descriptive edits on non-archived `COMPLETED` jobs with schedule fields disabled), and role-aware `AppShell` navigation.
- **Planned (Sessions 3–6):**
  - Technician assignment UI controls (`/jobs/[id]` and dedicated dispatch actions).
  - Status transition and parts-used recording UI + full job timeline viewer.
  - Dashboard KPI cards, breakdowns, 14-day chart, bulk assignment dialog, CSV download trigger, and running-late alerts view with nav count badge.

### Backend (`apps/api`)
- **Implemented (Sessions 1–2.1):**
  - NestJS 11 bootstrap ([`main.ts`](../apps/api/src/main.ts)) with global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), disabled `x-powered-by`, **no browser CORS headers** (`Access-Control-Allow-Origin` omitted so browser JS cannot call NestJS cross-origin and bypass BFF cookie isolation), and shutdown hooks.
  - Global `AllExceptionsFilter` ([`all-exceptions.filter.ts`](../apps/api/src/common/filters/all-exceptions.filter.ts)) emitting `x-request-id` correlation headers, mapping `HttpException` and Prisma error codes (`P2002` -> `409`, `P2003` -> `400`, `P2025` -> `404`), and logging sanitised structured JSON (`statusCode`, `method`, `path`, safe error class/code) without leaking raw `exception.message`, DB URLs, or bearer tokens.
  - Global `ConfigModule` ([`env.config.ts`](../apps/api/src/common/config/env.config.ts)) strictly validating `API_PORT`, `DATABASE_URL`, `APP_TIMEZONE`, `JWT_ACCESS_SECRET` (>= 32 chars, non-placeholder), `JWT_ACCESS_TTL` (strict format, no silent fallback), `BFF_CLIENT_IP_SECRET` (>= 32 chars, non-placeholder), and `APP_ORIGIN` (HTTPS required for non-loopback `production` URLs).
  - `PrismaModule`, `HealthModule` (`@Public()` `GET /health`), `UsersModule`, `AuthModule` (`POST /auth/login` protected by PostgreSQL-backed `LoginRateLimitGuard`, `GET /auth/me`, `POST /auth/logout`), and `JobsModule` (`POST /jobs`, `GET /jobs`, `GET /jobs/:id`, `PATCH /jobs/:id`, `POST /jobs/:id/archive`, `POST /jobs/:id/restore`).
  - Global `JwtAuthGuard` (all routes authenticated unless marked `@Public()`) and `RolesGuard` (`@Roles(...)`).
- **Planned (Sessions 3–6):**
  - `AssignmentsModule` (10-step scheduling concurrency transactions), `PartsModule`, `EventsModule` (read/note endpoints), `DashboardModule`, `AlertsModule`, and CSV dispatch export.

### Database (`PostgreSQL`)
- **Implemented (Sessions 1–2.1):**
  - Docker Compose `postgres:17-alpine` with persistent volume `field_service_dispatch_postgres_data`.
  - Three applied migrations (`20261201000000_init`, `20261201010000_strengthen_constraints_and_indexes`, `20261201020000_add_login_rate_limits`) and non-destructive, production-guarded demo user seed ([`seed.ts`](../apps/api/prisma/seed.ts)).
  - Isolated test DB harness ([`test-db.ts`](../apps/api/test/helpers/test-db.ts)) enforcing `_test` DB names, blocking production hosts/keywords and `NODE_ENV=production`, and checking `current_database()` before truncation.

---

## 3. Communication & Runtime Environments

| Piece | Local Development | Production Target | Communication |
|---|---|---|---|
| `apps/web` | `http://localhost:3000` (`pnpm dev:web`) | Vercel | Browser UI + same-origin BFF `/api/*` routes |
| `apps/api` | `http://localhost:3001` (`pnpm dev:api`) | Render Web Service | Server-to-server REST/JSON; browser CORS disabled (no `Access-Control-Allow-Origin`) |
| PostgreSQL | Docker Compose `postgres:17-alpine` (`5433` locally) | Managed PostgreSQL (Supabase / Render) | TCP/TLS via `DATABASE_URL` from `apps/api` only |

---

## 4. Implemented Authentication, BFF & Authorization Architecture

Because Vercel (`apps/web`) and Render (`apps/api`) sit on separate domains, cross-site third-party cookies are fragile and `localStorage` tokens expose credentials to XSS. Sessions 2–2.1 implement and harden the same-origin Next.js BFF boundary:

### A. Login, Cookie Issuance & Multi-Layer Rate Limiting
1. Browser submits email/password to `POST /api/auth/login` on `apps/web`.
2. BFF (`apps/web/src/lib/bff.ts`) verifies same-origin (`Origin` header, or `Referer` fallback, must exactly match `APP_ORIGIN`; otherwise returns `403`).
3. BFF (`rate-limit-bff.ts`) runs a fast per-instance IP pre-check (**5 attempts / 60s**) using trusted client IP resolution, signs `x-bff-client-ip` + `x-bff-timestamp` (<= 30s skew) with `BFF_CLIENT_IP_SECRET` (`HMAC-SHA256`), and forwards `{ email, password }` server-to-server to NestJS `POST /auth/login` (`cache: 'no-store'`, never forwarding browser cookies).
4. NestJS `LoginRateLimitGuard` ignores untrusted `X-Forwarded-For` headers (unless `TRUST_PROXY_HOPS` explicitly configures proxy hops), verifies the HMAC-signed BFF IP header, and calls `LoginRateLimitService` against PostgreSQL `login_rate_limits`:
   - Enforces **5 attempts per 60 seconds** per HMAC-hashed IP key (`ip:<clientIp>`) **and** per HMAC-hashed account key (`acct:<normalizedEmail>`).
   - Uses atomic `INSERT ... ON CONFLICT DO UPDATE` so distributed API replicas share rate-limit state without Redis, returning `429 Too Many Requests` with `Retry-After` on excess requests.
5. `AuthService` normalizes email (`trim().toLowerCase()`), verifies Argon2id hash (running a dummy Argon2id verify on unknown emails to equalize timing), checks `isActive === true`, and rejects invalid/unknown/inactive credentials uniformly with HTTP `401`.
6. NestJS returns `{ accessToken, user }` (`sub` claim only, `15m` TTL, `HS256`, `iss`, `aud`).
7. BFF strips `accessToken` from the browser response JSON (`{ user }` only) and writes `fsd_access_token` as **`HttpOnly`**, **`Secure`** (when `NODE_ENV === 'production'`), **`SameSite=Lax`**, **`Path=/`**, `maxAge` aligned with `JWT_ACCESS_TTL`.
8. **Direct API Security Boundary:** NestJS emits **no** `Access-Control-Allow-Origin` headers, blocking cross-origin browser JS calls (`fetch`/`XHR`). Non-browser callers reaching the API URL directly can only invoke `@Public()` routes (`GET /health`, PostgreSQL-rate-limited `POST /auth/login`) or present valid `Authorization: Bearer` tokens verified via global `JwtAuthGuard` + `RolesGuard`.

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

### D. Technician Resource Scoping
- `GET /jobs`:
  - `DISPATCHER`: queries all non-archived jobs (`archivedAt: null`), or all jobs when `?includeArchived=true`, ordered deterministically (`scheduledStartAt ASC, createdAt ASC, id ASC`) with database-side `skip`/`take` and `count`.
  - `TECHNICIAN`: queries **only** jobs having an active `JobAssignment` (`technicianId: actor.id, unassignedAt: null`), including assigned archived jobs. Rejects `?includeArchived` with `403` and unknown query params like `?technicianId` with `400`.
- `GET /jobs/:id`:
  - `DISPATCHER`: returns any job or `404`.
  - `TECHNICIAN`: returns the job only if actively assigned to `actor.id`; otherwise returns **`404 Not Found`** so existence of unassigned jobs is never disclosed.

---

## 5. Job CRUD Request Lifecycle (Implemented in Sessions 2–2.1)

1. **Create (`POST /jobs`):** `DISPATCHER` submits customer/site/description/priority/scheduledStartAt/duration; server forces `status = UNASSIGNED`, `scheduleVersion = 1`, `createdById = actor.id`, and writes `Job` + `JOB_CREATED` `JobEvent` inside one `prisma.$transaction`.
2. **Update (`PATCH /jobs/:id`):** `DISPATCHER` updates allowed fields inside `prisma.$transaction` after acquiring a row-level **`SELECT "id" FROM "jobs" WHERE "id" = $1::uuid FOR UPDATE`** lock (`10s` timeout) and verifying optional `expectedUpdatedAt` (`409 Conflict` if stale). `forbidNonWhitelisted` rejects execution/lifecycle fields (`status`, `createdById`, `scheduleVersion`, `archivedAt`, `completedAt`, `completionNote`, `assignedTechnicians`).
   - Non-archived **`COMPLETED` jobs** permit descriptive corrections (`customerName`, `siteAddress`, `description`, `priority`) while rejecting `scheduledStartAt` or `estimatedDurationMinutes` changes with `409 Conflict`.
   - Archived jobs cannot be edited (`409 Conflict`).
   - On non-completed jobs, when `scheduledStartAt` instant or `estimatedDurationMinutes` changes, `scheduleVersion` increments by 1 and `JOB_UPDATED` records `changedFields`, before/after values, and `scheduleChanged: true`. *(Session 3 will extend this locked transaction by locking assigned technician `users` rows in sorted UUID order and running interval overlap validation.)*
3. **Archive / Restore (`POST /jobs/:id/archive`, `POST /jobs/:id/restore`):** Acquires row-level `FOR UPDATE` lock inside `prisma.$transaction`, checks optional `expectedUpdatedAt`, atomically sets/clears `archivedAt`, and appends `JOB_ARCHIVED` / `JOB_RESTORED` (`409` on invalid archive state or stale concurrency timestamp). Status and history are never erased.

---

## 6. Scheduling Concurrency Protocol (Planned for Session 3)

Each job defines a half-open scheduled window **`[start, end)`** where `end = scheduled_start_at + estimated_duration_minutes`, overlapping iff `existingStart < newEnd && existingEnd > newStart` (back-to-back jobs allowed).

Every operation altering technician schedules (individual assignment, unassignment, reassignment, schedule updates, per-job bulk assignment) will execute inside `prisma.$transaction` (`READ COMMITTED`) using the 10-step sorted-UUID `SELECT ... FOR UPDATE` protocol:
1. Begin transaction.
2. Lock target `jobs` rows in sorted UUID order (`FOR UPDATE`).
3. Identify all affected technicians.
4. Lock affected active `TECHNICIAN` `users` rows in sorted UUID order (`FOR UPDATE`).
5. Query active assignments (`unassigned_at IS NULL`) joined to non-archived, non-completed jobs.
6. Exclude the edited job itself during schedule updates.
7. Reject overlaps with `409 Conflict` explaining the conflicting window.
8. Apply assignment/unassignment/schedule updates (incrementing `schedule_version` on schedule changes).
9. Record `job_events` in the same transaction.
10. Commit.

---

## 7. Job Lifecycle & Finalised Unassignment Policy (Planned for Sessions 3–4)

```text
UNASSIGNED ──▶ ASSIGNED ──▶ EN_ROUTE ──▶ ON_SITE ──▶ COMPLETED
```

- Assigning >= 1 technician transitions `UNASSIGNED -> ASSIGNED`; technicians advance `ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`; `COMPLETED` requires `completion_note` and >= 1 `part_usages` row and is terminal.
- Last-technician unassignment (dispatcher-only; technicians cannot unassign themselves):
  - `ASSIGNED` -> revert to `UNASSIGNED`
  - `EN_ROUTE` / `ON_SITE` -> **reject** until a replacement technician is assigned
  - `COMPLETED` -> **reject** all assignment edits

---

## 8. Business Timezone Strategy

- `APP_TIMEZONE` (default `Asia/Kolkata`) is validated at startup; UTC instants are stored in `TIMESTAMPTZ(6)`.
- Web forms/displays format and convert scheduled date/time in `APP_TIMEZONE` (`Asia/Kolkata`), and Sessions 3–5 reporting/CSV exports will compute day boundaries in `APP_TIMEZONE`.

---

## 9. Scope Intentionally Excluded

- Microservices, Redis, BullMQ, Kafka, Kubernetes.
- Public user registration.
- Session 3–6 features: technician assignment/reassignment endpoints, overlap service, lifecycle status transitions, parts recording, timeline UI, dashboard charts, bulk assignment, advanced search/filter/sort, CSV export, and late alerts.
