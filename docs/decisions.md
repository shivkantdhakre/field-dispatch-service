# Decisions

This log records the real architectural and database decisions made during Session 1 (including Session 1 finalisation). As of Session 1 closure, no implemented decision has been reversed; if a decision is changed in a later session, a `**Later reversed:**` note will be appended to that entry.

---

## Decision 1 — Modular Monolith (Next.js + NestJS) over Microservices

- **Chose:** A `pnpm` workspace monorepo with Next.js 15 (App Router + Tailwind CSS v4) in `apps/web` and a NestJS 11 REST API modular monolith in `apps/api`.
- **Rejected:** Putting all backend business logic into Next.js API routes/Server Actions, or splitting domains into microservices.
- **Why:** NestJS provides clear separation for DTO validation (`class-validator`), RBAC guards, Prisma transactions, and standalone deployment on Render alongside Next.js on Vercel. Keeping all backend modules in one process avoids distributed transactions and network hops for a ~12-technician operations app.

---

## Decision 2 — PostgreSQL over MongoDB

- **Chose:** PostgreSQL 17.
- **Rejected:** MongoDB or other document stores.
- **Why:** Preventing double-booking under concurrent requests (`SELECT ... FOR UPDATE`), enforcing partial unique active assignments, protecting append-only audit logs with database triggers, and querying server-filtered/paginated queues and 14-day dashboard metrics depend directly on relational ACID guarantees.

---

## Decision 3 — Prisma 6 ORM Paired with Custom SQL Migrations

- **Chose:** `prisma@6.19.3` + `@prisma/client@6.19.3`, generating base DDL via Prisma and enforcing PostgreSQL partial indexes, `CHECK` constraints, and triggers in managed SQL migrations.
- **Rejected:** Raw SQL/Knex without schema-generated TypeScript types, or adopting `prisma@8.0.0-rc.36` prerelease / `prisma@7` driver-adapter setup.
- **Why:** Prisma 6 works cleanly with NestJS 11 CommonJS without prerelease risk, and explicit custom SQL migrations enforce database-level invariants that Prisma Schema Language cannot express natively—without pretending application code alone enforces them.

---

## Decision 4 — Separate `job_assignments` Many-to-Many Table with Soft Unassignment

- **Chose:** Dedicated `job_assignments` join table (`assigned_by_id`, `assigned_at`, `unassigned_by_id`, `unassigned_at`) with a PostgreSQL partial unique index `(job_id, technician_id) WHERE unassigned_at IS NULL`.
- **Rejected:** Storing a `technician_ids UUID[]` array column on `jobs`, or deleting join rows upon unassignment.
- **Why:** Array columns lose FK integrity and assignment audit history; deleting rows destroys who assigned/unassigned a technician and when. Keeping rows with `unassigned_at` preserves full assignment history while the partial unique index blocks duplicate active assignments and permits future re-assignment.

---

## Decision 5 — Transaction-Safe Scheduling via Deterministic Row-Level Locking

- **Chose:** A uniform 10-step protocol inside `prisma.$transaction` (default `READ COMMITTED`) locking target `jobs` rows and affected technician `users` rows in sorted UUID order via `SELECT ... FOR UPDATE` across all assignment, unassignment, reassignment, schedule-change, and per-job bulk-assignment operations.
- **Rejected:** Non-locking `SELECT`-then-`INSERT` checks, `SERIALIZABLE` isolation retries, PostgreSQL advisory locks, or Redis distributed locks.
- **Why:** Unsynchronized `SELECT`-then-`INSERT` allows concurrent dispatchers to double-book the same technician. Sorted-UUID `FOR UPDATE` row locks prevent deadlocks and serialize concurrent schedule edits per technician with minimal latency and zero external lock infrastructure.

---

## Decision 6 — Database-Enforced Append-Only `job_events` History

- **Chose:** Append-only `job_events` table with `JobEventType`, `previous_status`, `new_status`, structured `JSONB` object `metadata` (`chk_job_events_metadata_is_object`), `ON DELETE RESTRICT` FKs, and PostgreSQL trigger `trg_job_events_append_only` (`BEFORE UPDATE OR DELETE`).
- **Rejected:** Mutable activity logs or relying solely on omitting `PATCH`/`DELETE` routes in NestJS.
- **Why:** Goal 9 requires timeline immutability even against dispatchers or accidental backend bugs. Enforcing immutability in PostgreSQL guarantees no existing event can ever be altered or removed.

---

## Decision 7 — Schedule-Version-Based Late Alert Dismissals

- **Chose:** Integer `schedule_version` on `jobs` (incremented whenever `scheduled_start_at` or `estimated_duration_minutes` changes) paired with `late_alert_dismissals` keyed by `UNIQUE (job_id, schedule_version)`.
- **Rejected:** A boolean `alert_dismissed` flag on `jobs` or deleting old dismissal rows on reschedule.
- **Why:** Goal 10 requires a dismissed alert to reappear if the job's scheduled window changes and expires again without completion. Versioning dismissals preserves dismissal audit records and cleanly scopes suppression to a single schedule version.

---

## Decision 8 — Derived `scheduled_end_at` vs. Materialized `completed_at`

- **Chose:** Compute `scheduled_start_at + estimated_duration_minutes` dynamically without storing `scheduled_end_at`, while storing `completed_at` on `jobs` (enforced symmetrically with `status = 'COMPLETED'` via DB `CHECK` constraints).
- **Rejected:** Storing redundant `scheduled_end_at` on `jobs`, or omitting `completed_at` and scanning `job_events` for dashboard counts.
- **Why:** Avoiding `scheduled_end_at` eliminates update-anomaly drift on schedule changes, while indexing `jobs.completed_at` keeps dashboard "completed today" and 14-day chart queries fast and simple.

---

## Decision 9 — Same-Origin Next.js BFF Cookie Authentication Boundary

- **Chose:** Short-lived JWT access token stored in an `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookie managed via same-origin Next.js BFF proxy routes forwarding to NestJS (`CORS_ORIGIN`, `credentials: true`), with NestJS enforcing JWT verification and RBAC on every API route.
- **Rejected:** Storing JWTs in `localStorage`, or direct cross-origin `SameSite=None` browser cookies between Vercel (`apps/web`) and Render (`apps/api`).
- **Why:** `localStorage` tokens are vulnerable to XSS, and cross-site third-party cookies between `.vercel.app` and `.onrender.com` face browser third-party cookie blocking. A same-origin BFF keeps cookies first-party and secure while keeping authorization strictly inside NestJS.

---

## Decision 10 — Server-Configured Business Timezone (`APP_TIMEZONE`)

- **Chose:** Store all timestamps as UTC `TIMESTAMPTZ(6)` and compute daily reporting/dashboard/CSV boundaries using a validated `APP_TIMEZONE` env variable (`Asia/Kolkata` as demonstration default).
- **Rejected:** Relying on browser local timezone or implicit server OS timezone.
- **Why:** Vercel/Render run in UTC by default while dispatch teams work in a fixed regional business day; relying on browser local time produces inconsistent "today" counts and CSV sheets across users.

---

## Decision 11 — Finalised Last-Technician Unassignment Policy

- **Chose:** Removing the last remaining active technician from `ASSIGNED` transitions the job back to `UNASSIGNED`; removing the last technician from `EN_ROUTE` or `ON_SITE` is rejected until a replacement is assigned; all assignment modifications on `COMPLETED` are rejected; technicians cannot remove themselves.
- **Rejected:** Silently reverting active `EN_ROUTE` or `ON_SITE` jobs back to `UNASSIGNED` when unassigning the only technician.
- **Why:** Reverting `ASSIGNED` (work not started) cleanly returns jobs to the queue, whereas `EN_ROUTE`/`ON_SITE` jobs represent active field execution that should not be orphaned without handing off to a replacement technician. *(Note: During initial Session 1 drafting, `EN_ROUTE`/`ON_SITE` unassignment was flagged as an open question proposing revert-to-`UNASSIGNED`; finalized here prior to Session 2/3 implementation.)*

---

## Decision 12 — Parameterized `POSTGRES_PORT` in Docker Compose

- **Chose:** Map `"${POSTGRES_PORT:-5432}:5432"` in [`docker-compose.yml`](../docker-compose.yml) (default `5432` in `.env.example`, locally set to `5433` in untracked `.env`).
- **Rejected:** Hardcoding `5432:5432` or stopping the host Windows `postgresql-x64-17` service.
- **Why:** Preserves standard `5432` defaults for fresh environments while avoiding collision with the host's pre-existing PostgreSQL service on `5432`.
