# Architecture

> **Status key:** Throughout this document, **Implemented (Session 1)** describes components already built and verified in code, while **Planned (Sessions 2–6)** describes the designed architecture that later sessions will implement on top of this foundation.

---

## 1. System Overview

Field Service Dispatch is structured as a **TypeScript modular monolith** inside a `pnpm` workspace monorepo. It coordinates ~12 field technicians across plumbing, HVAC, and appliance repair jobs with two roles (`DISPATCHER` and `TECHNICIAN`).

```
field-service-dispatch/
├── apps/
│   ├── web/    # Next.js (App Router, React 19, Tailwind CSS)
│   └── api/    # NestJS REST API + Prisma ORM + SQL migrations
├── docs/       # Architecture, schema, plan, decisions, AI prompt log
├── docker-compose.yml
└── .env.example
```

### Component Topology

```mermaid
flowchart LR
    Browser["Browser UI<br/>(Dispatcher & Technician)"]
    Web["apps/web<br/>Next.js App Router<br/>Local: :3000 | Prod: Vercel"]
    Api["apps/api<br/>NestJS REST API<br/>Local: :3001 | Prod: Render"]
    Db[("PostgreSQL 17<br/>Prisma ORM + SQL Constraints/Triggers<br/>Local: Docker Compose | Prod: Managed PG")]

    Browser -->|"Page loads / SSR"| Web
    Browser -->|"REST JSON over HTTPS (+ Cookies/JWT planned)"| Api
    Web -.->|"NEXT_PUBLIC_API_URL"| Api
    Api -->|"Prisma Client + Transactional SQL"| Db
```

---

## 2. Moving Pieces and Responsibilities

### Frontend (`apps/web`)
- **Implemented (Session 1):** Next.js 15 App Router workspace with Tailwind CSS v4 and a minimal `"Field Service Dispatch"` landing page (`apps/web/src/app/page.tsx`).
- **Planned (Sessions 2–6):**
  - Role-aware authenticated UI (login, dispatcher console vs technician job view).
  - Server-filtered, sorted, and paginated dispatch queue table.
  - Job creation/editing/archiving forms, technician assignment controls, and bulk assignment dialog with per-job result reporting.
  - Job detail view with immutable timeline, parts-used log, notes, and status progression actions.
  - Dashboard KPI cards, 14-day completed jobs chart, running-late alerts area with navigation count badge, and CSV dispatch sheet export trigger.

### Backend (`apps/api`)
- **Implemented (Session 1):**
  - NestJS 11 bootstrap (`src/main.ts`) with global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), environment-driven CORS (`CORS_ORIGIN`), and graceful shutdown hooks.
  - Global `ConfigModule` (`src/common/config/env.config.ts`) validating `API_PORT`, `CORS_ORIGIN`, and optional `DATABASE_URL`.
  - Global `PrismaModule` / `PrismaService` (`src/prisma/`) managing PostgreSQL lifecycle.
  - Database-aware `HealthModule` (`GET /health`) querying PostgreSQL (`SELECT 1`) and returning HTTP `200` when connected or HTTP `503` when unreachable.
- **Planned (Sessions 2–6):**
  - Modular domain modules (`AuthModule`, `UsersModule`, `JobsModule`, `AssignmentsModule`, `PartsModule`, `EventsModule`, `DashboardModule`, `AlertsModule`).
  - Server-side RBAC guards (`DISPATCHER` vs `TECHNICIAN`), job lifecycle state-machine validation, transactional scheduling conflict checks, CSV streaming/export, and audit event recording.

### Database (`PostgreSQL`)
- **Implemented (Session 1):**
  - Configured via `docker-compose.yml` (`postgres:17-alpine`) with environment-driven credentials, persistent named volume `field_service_dispatch_postgres_data`, and container health check (`pg_isready`).
  - Complete relational Prisma schema (`apps/api/prisma/schema.prisma`) and initial SQL migration (`apps/api/prisma/migrations/20261201000000_init/migration.sql`) defining all 6 core tables, foreign keys, composite indexes, partial unique index, `CHECK` constraints, and the `job_events` append-only trigger.

---

## 3. Communication & Runtime Environments

| Piece | Local Development | Production Target | Communication |
|---|---|---|---|
| `apps/web` | `http://localhost:3000` (`pnpm dev:web`) | Vercel | Serves UI to browser; reads `NEXT_PUBLIC_API_URL` |
| `apps/api` | `http://localhost:3001` (`pnpm dev:api`) | Render Web Service | REST/JSON over HTTP/HTTPS with CORS configured for web origin |
| PostgreSQL | Docker Compose `postgres:17-alpine` (`${POSTGRES_PORT:-5432}:5432`) | Managed PostgreSQL (e.g., Supabase or Render Postgres) | TCP/TLS via `DATABASE_URL` from `apps/api` only (never exposed to browser) |

The browser never connects directly to PostgreSQL. All data access, filtering, pagination, authorization, and state transitions flow through the NestJS REST API.

---

## 4. Representative Request Paths

### A. Implemented End-to-End Request Path: `GET /health`
1. Client sends `GET http://localhost:3001/health`.
2. NestJS routes the request to `HealthController.check()` (`apps/api/src/health/health.controller.ts`).
3. `HealthController` delegates to `HealthService.check()` (`apps/api/src/health/health.service.ts`).
4. `HealthService` executes `await this.prisma.$queryRaw\`SELECT 1\`` via `PrismaService`.
5. If PostgreSQL responds: `HealthController` returns HTTP `200 OK` with `{ "status": "ok", "database": "connected", "timestamp": "..." }`.
6. If PostgreSQL is unreachable: `HealthService` logs a sanitized error (never exposing `DATABASE_URL`) and `HealthController` sets HTTP `503 Service Unavailable` with `{ "status": "error", "database": "disconnected", "timestamp": "..." }`.

### B. Planned End-to-End Request Path: Assigning Technicians (`POST /jobs/:id/assignments`, Session 3)
1. Dispatcher submits technician IDs from `apps/web` to `POST /jobs/:id/assignments`.
2. Auth and Role Guards verify an authenticated `DISPATCHER` JWT/session.
3. ValidationPipe validates the DTO (`technicianIds: UUID[]`) via `class-validator`.
4. `AssignmentsService` runs the conflict-checked PostgreSQL transaction (see Section 5 below), updates `jobs.status` from `UNASSIGNED` to `ASSIGNED` if needed, inserts `job_assignments`, appends `TECHNICIAN_ASSIGNED` (and `STATUS_CHANGED` if transitioned) to `job_events`, and returns the updated assignment state.

---

## 5. Scheduling Conflict Prevention Strategy (Planned for Session 3)

Each job defines a half-open time interval **`[start, end)`**:
- `start = job.scheduled_start_at`
- `end = job.scheduled_start_at + make_interval(mins => job.estimated_duration_minutes)`

Two intervals `[A_start, A_end)` and `[B_start, B_end)` overlap if and only if:
```text
A_start < B_end  AND  A_end > B_start
```
Back-to-back jobs where `A_end == B_start` do **not** overlap (`A_start < B_end` holds, `A_end > B_start` is false).

### Concurrency Race Condition & Transactional Locking
A naive `SELECT` for conflicts followed by `INSERT` suffers from a TOCTOU race if two dispatchers concurrently assign two overlapping jobs to the same technician—both transactions could pass the `SELECT` check before either commits.

To prevent double-booking under concurrency, all assignment creation and schedule-window updates on assigned jobs will execute inside a single PostgreSQL transaction (`prisma.$transaction`) using **deterministic row-level locks**:
1. Begin database transaction.
2. Sort target `technicianId` values lexicographically and lock matching rows in `users` using `SELECT id FROM users WHERE id = ANY($1::uuid[]) AND role = 'TECHNICIAN' AND is_active = true ORDER BY id ASC FOR UPDATE`.
   - Deterministic ID ordering eliminates circular lock-wait deadlocks when multi-technician assignments overlap.
3. Lock the target `jobs` row (`SELECT ... FROM jobs WHERE id = $jobId FOR UPDATE`) to serialize concurrent edits/assignments on the same job.
4. Query active assignments (`unassigned_at IS NULL`) for those technicians joined to non-archived (`archived_at IS NULL`), non-completed (`status <> 'COMPLETED'`) jobs whose `[scheduled_start_at, scheduled_start_at + estimated_duration_minutes)` overlaps the candidate window.
   - When updating the schedule window of an already-assigned job, lock all currently assigned technicians in deterministic ID order and exclude `job.id` itself from the conflict check.
5. Reject with an explanatory `409 Conflict` error listing the conflicting job/window if any overlap exists.
6. Insert active `job_assignments` row(s) (backed by partial unique index `uq_job_assignments_active_job_technician` to prevent duplicate assignment to the same job).
7. Transition `jobs.status` from `UNASSIGNED` to `ASSIGNED` if applicable.
8. Append immutable `TECHNICIAN_ASSIGNED` (and `STATUS_CHANGED` when applicable) rows to `job_events`.
9. Commit the transaction.

**Why this fits ~12 technicians:** Contention is per-technician row lock within a tiny workforce (~12 active technicians), transactions take a few milliseconds, and PostgreSQL row locking requires zero external coordination services (no Redis distributed locks or advisory-lock key management).

---

## 6. Job Lifecycle & Identified Edge Cases (Planned for Sessions 3–4)

Intended state machine:
```text
UNASSIGNED ──▶ ASSIGNED ──▶ EN_ROUTE ──▶ ON_SITE ──▶ COMPLETED
```

Rules:
- Assigning at least one technician to an `UNASSIGNED` job transitions it to `ASSIGNED`.
- Assigned technicians advance `ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`.
- Transitioning to `COMPLETED` requires a non-empty `completion_note` and at least one `part_usages` row on the job.
- `COMPLETED` is terminal: no backward transitions, no status edits, and no technician assignment changes once completed.
- All invalid transitions are rejected on the server (`400`/`409`) with an explanatory error message.

### Schedule Updates vs. Status Transitions
- Editing a job's `scheduledStartAt` or `estimatedDurationMinutes` is a **schedule update**: it validates conflicts for all currently assigned technicians, increments `jobs.schedule_version`, and records a `SCHEDULE_CHANGED` event (allowing previously dismissed late alerts to reappear if the new window also passes). It does **not** alter `jobs.status`.
- Advancing workflow progress is a **status transition**: it validates the state machine and records `STATUS_CHANGED` (plus `JOB_COMPLETED` when reaching `COMPLETED`).

### Open Assumption Requiring Validation Before Session 3: Removing the Last Technician
- **Ambiguity in brief:** The brief specifies assigning a technician moves `UNASSIGNED -> ASSIGNED`, but does not specify what happens if a dispatcher unassigns the **last remaining** technician from a job.
- **Proposed simplest policy:**
  - If the job is `ASSIGNED` (or `EN_ROUTE`/`ON_SITE`) and its last active technician is unassigned, automatically transition the job back to `UNASSIGNED` (emitting `TECHNICIAN_UNASSIGNED` + `STATUS_CHANGED` in `job_events`) so no active job sits in an assigned/in-progress state with zero assigned technicians.
  - **Open question to confirm before Session 3/4:** Should unassigning the last technician when a job is already `EN_ROUTE` or `ON_SITE` be allowed (reverting to `UNASSIGNED`), or should dispatchers be required to assign a replacement technician first?
- **Archiving assumption:** Archiving sets `archived_at` without erasing assignments or changing `status` (allowing clean restoration), and archived jobs (`archived_at IS NOT NULL`) are excluded from technician scheduling conflict checks and running-late alerts.

---

## 7. What Was Intentionally Excluded

To keep the system proportional to a ~12-technician operations app and avoid overengineering:
- **No microservices or message brokers** (no Kafka, RabbitMQ, or BullMQ; synchronous transactional REST requests are simpler and stronger for conflict consistency).
- **No Redis cache or distributed lock manager** (PostgreSQL handles session/query load and `FOR UPDATE` locking natively at this scale).
- **No Kubernetes or multi-container orchestration** (single NestJS container/service on Render + Next.js on Vercel).
- **No stretch features in baseline scope** (no route optimization, GPS live tracking, photo uploads, inventory stock deduction, customer notifications, or AI features).
- **No dummy UI stubs or premature empty backend feature modules** in Session 1.
