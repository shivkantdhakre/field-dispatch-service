# Architecture

> **Status key:** Throughout this document, **Implemented (Session 1)** describes components already built and verified in code, while **Planned (Sessions 2–6)** describes the designed architecture that later sessions will implement on top of this foundation.

---

## 1. System Overview

Field Service Dispatch is structured as a **TypeScript modular monolith** inside a `pnpm` workspace monorepo. It coordinates ~12 field technicians across plumbing, HVAC, and appliance repair jobs with two roles (`DISPATCHER` and `TECHNICIAN`).

```text
field-service-dispatch/
├── apps/
│   ├── web/    # Next.js 15 (App Router, React 19, Tailwind CSS v4)
│   └── api/    # NestJS 11 REST API + Prisma 6 ORM + SQL migrations
├── docs/       # Architecture, schema, plan, decisions, AI prompt log
├── docker-compose.yml
└── .env.example
```

### Component Topology

```mermaid
flowchart LR
    Browser["Browser UI<br/>(Dispatcher & Technician)"]
    Web["apps/web<br/>Next.js App Router + Same-Origin BFF Proxy (Planned)<br/>Local: :3000 | Prod: Vercel"]
    Api["apps/api<br/>NestJS REST API (RBAC, Validation, Transactions)<br/>Local: :3001 | Prod: Render"]
    Db[("PostgreSQL 17<br/>Prisma ORM + SQL Constraints & Triggers<br/>Local: Docker Compose (:5433/:5432) | Prod: Managed PG")]

    Browser -->|"Page loads & same-origin /api proxy calls (HttpOnly cookie)"| Web
    Web -->|"REST JSON over HTTPS (Auth + CORS)"| Api
    Api -->|"Prisma Client + Transactional Row Locks"| Db
```

---

## 2. Moving Pieces and Responsibilities

### Frontend (`apps/web`)
- **Implemented (Session 1):**
  - Next.js 15 App Router workspace with React 19, Tailwind CSS v4, ESLint 9 flat config, and a minimal `"Field Service Dispatch"` landing page ([`apps/web/src/app/page.tsx`](../apps/web/src/app/page.tsx)).
- **Planned (Sessions 2–6):**
  - Same-origin Next.js BFF proxy route handlers forwarding authenticated browser requests to NestJS.
  - Login flow and role-aware workspace (Dispatcher console vs. Technician "My Jobs" view).
  - Server-filtered, sorted, and paginated dispatch queue table.
  - Job creation/editing/archiving/restoration forms, technician assignment controls, and bulk assignment dialog with per-job result reporting.
  - Job detail view with immutable timeline, parts-used log, notes, and status progression actions.
  - Dashboard KPI cards, breakdowns by status and technician, 14-day completed jobs chart, running-late alerts view with navigation count badge, and CSV dispatch sheet export trigger.

### Backend (`apps/api`)
- **Implemented (Session 1):**
  - NestJS 11 bootstrap ([`apps/api/src/main.ts`](../apps/api/src/main.ts)) with global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), environment-driven CORS (`CORS_ORIGIN`, `credentials: true`), and graceful shutdown hooks.
  - Global `ConfigModule` with startup environment validation ([`apps/api/src/common/config/env.config.ts`](../apps/api/src/common/config/env.config.ts)) enforcing `API_PORT`, `CORS_ORIGIN`, a valid `postgresql://`/`postgres://` `DATABASE_URL`, and a valid IANA `APP_TIMEZONE` (default `Asia/Kolkata`).
  - Global `PrismaModule` / `PrismaService` ([`apps/api/src/prisma/prisma.service.ts`](../apps/api/src/prisma/prisma.service.ts)) managing PostgreSQL connection lifecycle without crashing `/health` availability reporting if the DB is temporarily unreachable.
  - Database-aware `HealthModule` (`GET /health`) executing `SELECT 1` against PostgreSQL and returning HTTP `200` when connected or HTTP `503` when unreachable without leaking secrets or stack traces.
- **Planned (Sessions 2–6):**
  - Domain modules: `AuthModule`, `UsersModule`, `JobsModule`, `AssignmentsModule`, `PartsModule`, `EventsModule`, `DashboardModule`, `AlertsModule`.
  - Server-side JWT verification & RBAC guards (`DISPATCHER` vs. `TECHNICIAN`), lifecycle state-machine validation, 10-step transactional scheduling concurrency control, CSV export, and transactional audit logging.

### Database (`PostgreSQL`)
- **Implemented (Session 1):**
  - Docker Compose service (`postgres:17-alpine`) in [`docker-compose.yml`](../docker-compose.yml) with environment-driven credentials, persistent named volume `field_service_dispatch_postgres_data`, configurable host port `${POSTGRES_PORT:-5432}:5432`, and `pg_isready` health check.
  - Prisma schema ([`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma)) and two applied migrations ([`20261201000000_init`](../apps/api/prisma/migrations/20261201000000_init/migration.sql) and [`20261201010000_strengthen_constraints_and_indexes`](../apps/api/prisma/migrations/20261201010000_strengthen_constraints_and_indexes/migration.sql)) enforcing 6 core tables, FKs (`ON DELETE RESTRICT`), partial unique active-assignment index, `CHECK` constraints, and the `job_events` append-only trigger.

---

## 3. Communication & Runtime Environments

| Piece | Local Development | Production Target | Communication |
|---|---|---|---|
| `apps/web` | `http://localhost:3000` (`pnpm dev:web`) | Vercel | Serves SSR/UI and same-origin BFF `/api/*` proxy routes |
| `apps/api` | `http://localhost:3001` (`pnpm dev:api`) | Render Web Service | REST/JSON over HTTP/HTTPS; strict `CORS_ORIGIN` (`credentials: true`) |
| PostgreSQL | Docker Compose `postgres:17-alpine` (`5433` locally due to host PG on `5432`) | Managed PostgreSQL (e.g., Supabase or Render Postgres) | TCP/TLS via `DATABASE_URL` from `apps/api` only |

The browser never communicates directly with PostgreSQL.

---

## 4. Authentication Architecture (Finalised for Session 2)

Because production separates **Vercel** (`apps/web`) and **Render** (`apps/api`) onto different sites/origins, relying on browser cross-site `SameSite=None` cookies risks third-party cookie blocking in modern browsers, while storing JWTs in `localStorage` exposes credentials to XSS.

### Chosen Strategy: Short-Lived JWT in `HttpOnly` Cookie + Same-Origin Next.js BFF Proxy
1. **Login & Cookie Issuance:**
   - The browser submits credentials to a same-origin Next.js route handler (`/api/auth/login`), which forwards to NestJS `POST /auth/login`.
   - NestJS verifies email/password (`is_active = true`) and signs a short-lived JWT access token (`expiresIn`, e.g., `15m`–`60m` or session lifetime appropriate to dispatch shifts).
   - The Next.js BFF sets the JWT in an **`HttpOnly`**, **`Secure`** (in production HTTPS), **`SameSite=Lax`**, `Path=/` first-party cookie on the frontend origin. No token is ever stored in `localStorage` or readable by client JavaScript.
2. **Authenticated Requests:**
   - Browser client components call same-origin `/api/...` routes on `apps/web`; the BFF reads the `HttpOnly` cookie and forwards the token (`Authorization: Bearer <jwt>` or forwarded cookie) server-to-server to NestJS on Render.
   - Next.js Server Components can also attach the cookie from `cookies()` during SSR without exposing tokens to the client bundle.
3. **CSRF & CORS Protection:**
   - First-party `SameSite=Lax` prevents cross-site state-changing form/fetch CSRF, reinforced by verifying `Origin`/`Referer` matches the frontend host on mutating BFF requests.
   - NestJS maintains strict `CORS_ORIGIN` allowlisting (`credentials: true`) so untrusted browser origins cannot invoke the API directly.
4. **Clear Boundary Separation:**
   - **Browser / Next.js BFF Authentication Boundary:** Holds only the opaque `HttpOnly` cookie, handles login/logout cookie lifecycle, and gates SSR UI views—it never acts as the authority for role or data permissions.
   - **NestJS Authorization Boundary:** Independently validates the JWT on every API endpoint, checks active account status, enforces `@Roles(UserRole.DISPATCHER)` vs. `@Roles(UserRole.TECHNICIAN)` guards, and scopes technician queries/mutations exclusively to jobs where the authenticated user holds an active `job_assignments` row (`unassigned_at IS NULL`).

---

## 5. Representative Request Paths

### A. Implemented End-to-End Request Path: `GET /health`
1. Client requests `GET http://localhost:3001/health`.
2. `HealthController.check()` delegates to `HealthService.check()`.
3. `HealthService` executes `await this.prisma.$queryRaw\`SELECT 1\`` via `PrismaService`.
4. Connected: returns HTTP `200 OK` with `{"status":"ok","database":"connected","timestamp":"..."}`.
5. Disconnected: logs `"Health check failed: PostgreSQL is unreachable"` and returns HTTP `503 Service Unavailable` with `{"status":"error","database":"disconnected","timestamp":"..."}` (no secrets or stack traces).

### B. Planned End-to-End Request Path: Assign Technicians (`POST /jobs/:id/assignments`, Session 3)
1. Dispatcher triggers assignment in `apps/web` -> Next.js BFF forwards authenticated request to NestJS `POST /jobs/:id/assignments`.
2. NestJS Auth Guard validates JWT; Roles Guard requires `DISPATCHER`; `ValidationPipe` validates `technicianIds` (`UUID[]`).
3. `AssignmentsService` executes the 10-step concurrency-safe transaction below, inserts `job_assignments`, updates `jobs.status` (`UNASSIGNED -> ASSIGNED` if needed), appends `job_events`, and commits.

---

## 6. Scheduling Concurrency Protocol (Finalised for Session 3)

Each job defines a half-open scheduled window **`[start, end)`**:
- `start = job.scheduled_start_at`
- `end = job.scheduled_start_at + make_interval(mins => job.estimated_duration_minutes)`

Two intervals overlap if and only if:
```typescript
existingStart < newEnd && existingEnd > newStart
```
Back-to-back jobs (`existingEnd === newStart`) do **not** conflict.

### Standard 10-Step Transactional Locking Protocol
Every operation that alters technician schedules—**individual assignment, unassignment, reassignment, schedule updates, and per-job bulk assignment**—executes inside `prisma.$transaction` under PostgreSQL default `READ COMMITTED` using deterministic `SELECT ... FOR UPDATE` row locks:

1. **Begin** a database transaction.
2. **Lock relevant `jobs` row(s)** in sorted UUID order (`SELECT id FROM jobs WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR UPDATE`) when operating on existing jobs.
3. **Identify all affected technicians** (candidate technicians being assigned and/or technicians already holding active assignments on the job).
4. **Lock relevant technician `users` rows** in sorted UUID order (`SELECT id FROM users WHERE id = ANY($1::uuid[]) AND role = 'TECHNICIAN' AND is_active = true ORDER BY id ASC FOR UPDATE`). Verify every requested technician exists, is active, and has role `TECHNICIAN`.
5. **Query active assignments** (`unassigned_at IS NULL`) for the locked technicians joined to active (`archived_at IS NULL`), non-completed (`status <> 'COMPLETED'`) jobs and compute their `[start, end)` windows.
6. **Exclude the current job** (`job.id <> $targetJobId`) when validating a schedule change on an already-assigned job.
7. **Reject conflicting assignments** if `existingStart < newEnd && existingEnd > newStart` with an explanatory `409 Conflict` listing the conflicting job/window.
8. **Apply the mutation** (insert `job_assignments`, set `unassigned_at`/`unassigned_by_id`, update `jobs.status` or `scheduled_start_at`/`estimated_duration_minutes`, increment `schedule_version` when schedule changes).
9. **Record immutable `job_events` row(s)** inside the same transaction.
10. **Commit** the transaction.

**Why row-level `FOR UPDATE` without changing isolation level or adding advisory locks:** At ~12 technicians, locking target `jobs` and `users` rows in deterministic sorted UUID order serializes concurrent edits per technician with zero deadlock cycles, zero `SERIALIZABLE` serialization-failure retry loops, and zero synthetic advisory-lock key management. Note: bulk assignment runs this protocol per job so non-conflicting jobs commit while conflicting ones report per-job failure details.

---

## 7. Job Lifecycle & Finalised Unassignment Policy (Planned for Sessions 3–4)

```text
UNASSIGNED ──▶ ASSIGNED ──▶ EN_ROUTE ──▶ ON_SITE ──▶ COMPLETED
```

- Assigning >= 1 technician to `UNASSIGNED` moves it to `ASSIGNED`.
- Assigned technicians advance `ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`.
- Transitioning to `COMPLETED` requires a non-empty `completion_note` and >= 1 `part_usages` record on the job, and sets `completed_at`.
- `COMPLETED` is terminal: no backward status transitions and no assignment edits.
- Schedule edits (`SCHEDULE_CHANGED`, incrementing `schedule_version`) are distinct from status transitions (`STATUS_CHANGED`).

### Finalised Last-Technician Unassignment Policy
Only dispatchers manage assignments; technicians cannot unassign themselves. When multiple technicians are assigned, removing one is permitted as long as >= 1 active technician remains. When removing the **last remaining** active technician:

| Current Job State | Last Technician Removed | Rationale |
|---|---|---|
| `ASSIGNED` | Return job status to `UNASSIGNED` (record `TECHNICIAN_UNASSIGNED` + `STATUS_CHANGED`) | No field travel has begun; job cleanly returns to unassigned queue |
| `EN_ROUTE` | **Reject** (`409 Conflict`) until a replacement technician is assigned first | Prevents stranding an active in-transit dispatch with zero owners |
| `ON_SITE` | **Reject** (`409 Conflict`) until a replacement technician is assigned first | Prevents stranding an active on-site job with zero owners |
| `COMPLETED` | **Reject** (`409 Conflict`) all assignment modifications | Completed jobs and historical assignments are immutable |

**Archiving policy:** Archiving sets `archived_at` without changing `status` or deleting assignment history; archived jobs (`archived_at IS NOT NULL`) are excluded from scheduling conflict checks and running-late alerts.

---

## 8. Business Timezone Strategy (Finalised for Sessions 2–6)

- **Configuration:** `APP_TIMEZONE` environment variable (demonstration default `APP_TIMEZONE=Asia/Kolkata`), validated at API startup as a valid IANA time zone in [`env.config.ts`](../apps/api/src/common/config/env.config.ts).
- **Persistence:** All database timestamps use PostgreSQL `TIMESTAMPTZ(6)` storing UTC instants.
- **Reporting & Exports:** Backend services convert UTC instants into `APP_TIMEZONE` boundaries whenever computing:
  - Dashboard "jobs scheduled today" and "jobs completed today".
  - The 14-day completed-jobs daily bar chart buckets.
  - Selected-day dispatch queue filters and CSV dispatch sheet exports.
  - Never relies on the browser's local timezone or an implicit host OS timezone.

---

## 9. Scope Intentionally Excluded

- Microservices, Kafka, RabbitMQ, BullMQ, Redis, and Kubernetes (overkill for ~12 technicians).
- Route optimization, live customer GPS tracking, before/after photo uploads, inventory deduction, signature capture, automated customer notifications, and AI features.
- Any Session 2+ application endpoints or dummy UI dashboards in Session 1.
