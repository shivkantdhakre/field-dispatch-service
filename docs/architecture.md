# Architecture

> **Status key:** Throughout this document, **Implemented (Sessions 1–2)** describes components built and verified in code, while **Planned (Sessions 3–6)** describes the designed architecture for upcoming sessions.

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
- **Implemented (Sessions 1–2):**
  - Next.js 15 App Router workspace with React 19, Tailwind CSS v4, and ESLint 9 flat config.
  - Server-only environment helper ([`server-env.ts`](../apps/web/src/lib/server-env.ts)) reading `BACKEND_API_URL`, `APP_ORIGIN`, `JWT_ACCESS_TTL`, and `APP_TIMEZONE` without exposing secrets via `NEXT_PUBLIC_*`.
  - Explicit same-origin BFF route handlers (no wildcard proxy):
    - `POST /api/auth/login`
    - `GET /api/auth/me`
    - `POST /api/auth/logout`
    - `GET /api/jobs`, `POST /api/jobs`
    - `GET /api/jobs/[id]`, `PATCH /api/jobs/[id]`
    - `POST /api/jobs/[id]/archive`, `POST /api/jobs/[id]/restore`
  - UI screens: `/`, `/login`, `(app)/dashboard`, `/jobs` (server-paginated list with dispatcher archive toggle), `/jobs/new`, `/jobs/[id]`, `/jobs/[id]/edit`, and role-aware `AppShell` navigation.
- **Planned (Sessions 3–6):**
  - Technician assignment UI controls (`/jobs/[id]` and dedicated dispatch actions).
  - Status transition and parts-used recording UI + full job timeline viewer.
  - Dashboard KPI cards, breakdowns, 14-day chart, bulk assignment dialog, CSV download trigger, and running-late alerts view with nav count badge.

### Backend (`apps/api`)
- **Implemented (Sessions 1–2):**
  - NestJS 11 bootstrap ([`main.ts`](../apps/api/src/main.ts)) with global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), strict `CORS_ORIGIN`, and shutdown hooks.
  - Global `AllExceptionsFilter` ([`all-exceptions.filter.ts`](../apps/api/src/common/filters/all-exceptions.filter.ts)) mapping `HttpException` and Prisma error codes (`P2002` -> `409`, `P2003` -> `400`, `P2025` -> `404`) without leaking SQL or stack traces.
  - Global `ConfigModule` ([`env.config.ts`](../apps/api/src/common/config/env.config.ts)) validating `API_PORT`, `CORS_ORIGIN`, `DATABASE_URL`, `APP_TIMEZONE`, `JWT_ACCESS_SECRET` (>= 32 chars, rejecting placeholders), `JWT_ACCESS_TTL`, and `APP_ORIGIN`.
  - `PrismaModule`, `HealthModule` (`@Public()` `GET /health`), `UsersModule`, `AuthModule` (`POST /auth/login` with `@Throttle` 5 req/min per IP, `GET /auth/me`, `POST /auth/logout`), and `JobsModule` (`POST /jobs`, `GET /jobs`, `GET /jobs/:id`, `PATCH /jobs/:id`, `POST /jobs/:id/archive`, `POST /jobs/:id/restore`).
  - Global `JwtAuthGuard` (all routes authenticated unless marked `@Public()`) and `RolesGuard` (`@Roles(...)`).
- **Planned (Sessions 3–6):**
  - `AssignmentsModule` (10-step scheduling concurrency transactions), `PartsModule`, `EventsModule` (read/note endpoints), `DashboardModule`, `AlertsModule`, and CSV dispatch export.

### Database (`PostgreSQL`)
- **Implemented (Sessions 1–2):**
  - Docker Compose `postgres:17-alpine` with persistent volume `field_service_dispatch_postgres_data`.
  - Two applied migrations (`20261201000000_init`, `20261201010000_strengthen_constraints_and_indexes`) and idempotent demo user seed ([`seed.ts`](../apps/api/prisma/seed.ts)).

---

## 3. Communication & Runtime Environments

| Piece | Local Development | Production Target | Communication |
|---|---|---|---|
| `apps/web` | `http://localhost:3000` (`pnpm dev:web`) | Vercel | Browser UI + same-origin BFF `/api/*` routes |
| `apps/api` | `http://localhost:3001` (`pnpm dev:api`) | Render Web Service | REST/JSON over HTTP/HTTPS; `CORS_ORIGIN` restricted |
| PostgreSQL | Docker Compose `postgres:17-alpine` (`5433` locally) | Managed PostgreSQL (Supabase / Render) | TCP/TLS via `DATABASE_URL` from `apps/api` only |

---

## 4. Implemented Authentication, BFF & Authorization Architecture

Because Vercel (`apps/web`) and Render (`apps/api`) sit on separate domains, cross-site third-party cookies are fragile and `localStorage` tokens expose credentials to XSS. Session 2 implements the same-origin Next.js BFF pattern:

### A. Login & Cookie Issuance Flow
1. Browser submits email/password to `POST /api/auth/login` on `apps/web`.
2. BFF (`apps/web/src/lib/bff.ts`) verifies same-origin (`Origin` header, or `Referer` fallback, must exactly match `APP_ORIGIN`; otherwise returns `403`).
3. BFF forwards `{ email, password }` server-to-server to NestJS `POST /auth/login` (`cache: 'no-store'`, never forwarding browser cookies).
4. NestJS `ThrottlerGuard` limits login attempts to **5 requests per 60 seconds per IP** (`429 Too Many Requests` thereafter).
   - *Limitation:* In-memory `ThrottlerStorage` is per API instance; across horizontally scaled Render instances without Redis, an attacker could attempt 5/min per instance, and behind a BFF without trusted forwarded-IP parsing, multiple users sharing the BFF egress IP share the bucket unless trusted proxy forwarding is added later.
5. `AuthService` normalizes email (`trim().toLowerCase()`), verifies Argon2id hash (running a dummy Argon2id verify on unknown emails to equalize timing), checks `isActive === true`, and rejects invalid/unknown/inactive credentials uniformly with HTTP `401`.
6. NestJS returns `{ accessToken, user }` (`sub` claim only, `15m` TTL, `HS256`, `iss`, `aud`).
7. BFF strips `accessToken` from the browser response JSON (`{ user }` only) and writes `fsd_access_token` as **`HttpOnly`**, **`Secure`** (when `NODE_ENV === 'production'`), **`SameSite=Lax`**, **`Path=/`**, `maxAge` aligned with `JWT_ACCESS_TTL`.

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

## 5. Job CRUD Request Lifecycle (Implemented in Session 2)

1. **Create (`POST /jobs`):** `DISPATCHER` submits customer/site/description/priority/scheduledStartAt/duration; server forces `status = UNASSIGNED`, `scheduleVersion = 1`, `createdById = actor.id`, and writes `Job` + `JOB_CREATED` `JobEvent` inside one `prisma.$transaction`.
2. **Update (`PATCH /jobs/:id`):** `DISPATCHER` updates allowed fields on non-archived, non-completed jobs (`forbidNonWhitelisted` rejects `status`, `createdById`, `scheduleVersion`, `archivedAt`, `completedAt`, `completionNote`, `assignedTechnicians`). If `scheduledStartAt` instant or `estimatedDurationMinutes` changes, `scheduleVersion` increments by 1 and `JOB_UPDATED` records `changedFields`, before/after values, and `scheduleChanged: true`. *(Session 3 hook in `JobsService.update` will lock job + assigned technicians and run conflict validation inside this transaction.)*
3. **Archive / Restore (`POST /jobs/:id/archive`, `POST /jobs/:id/restore`):** Atomically sets/clears `archivedAt` and appends `JOB_ARCHIVED` / `JOB_RESTORED` (`409` on invalid current archive state). Status and history are never erased.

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
