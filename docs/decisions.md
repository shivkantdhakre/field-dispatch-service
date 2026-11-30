# Decisions

This log records the key architectural and database decisions made during Session 1. As of Session 1, no decision has been reversed; if a decision is changed in a later session, a `**Later reversed:**` note will be appended to that entry.

---

## Decision 1 — Monorepo Modular Monolith with Next.js + NestJS

- **Chose:** A `pnpm` monorepo with Next.js (App Router + Tailwind CSS) in `apps/web` and a NestJS REST API modular monolith in `apps/api`.
- **Rejected:** Putting backend logic inside Next.js API routes/Server Actions, or splitting into separate microservices per domain.
- **Why:** NestJS gives a clean, explicit backend boundary with dependency injection, DTO validation (`class-validator`), guards for server-side RBAC, and straightforward deployment as a single service on Render alongside Next.js on Vercel. Keeping it a modular monolith avoids microservice network overhead and distributed transaction complexity for a ~12-technician app.

---

## Decision 2 — PostgreSQL over MongoDB

- **Chose:** PostgreSQL 17.
- **Rejected:** MongoDB (or other document databases).
- **Why:** Core requirements rely heavily on relational integrity and multi-row ACID guarantees: preventing double-booking under concurrent dispatcher requests via `SELECT ... FOR UPDATE` row locks, enforcing a partial unique active assignment index, protecting append-only audit logs with database triggers, and running server-side filtered/sorted/paginated queries and dashboard aggregations.

---

## Decision 3 — Prisma 6 ORM Paired with Custom SQL Migrations

- **Chose:** `prisma@6.19.3` and `@prisma/client@6.19.3`, generating base DDL with Prisma and appending PostgreSQL-specific constraints/triggers in SQL migrations.
- **Rejected:** Raw SQL/Knex with no schema-level type generation, or adopting `prisma@8.0.0-rc.36` (prerelease) / `prisma@7` driver-adapter setup.
- **Why:** Prisma 6 provides strong TypeScript client typing and predictable CommonJS integration with NestJS 11 (`@nestjs/core@^11.2.12`) without prerelease risk or adapter boilerplate. Where Prisma Schema Language cannot express PostgreSQL features (partial unique indexes, `CHECK` constraints, `BEFORE UPDATE OR DELETE` triggers), custom SQL in `migration.sql` keeps enforcement in the database rather than pretending application code alone guarantees them.

---

## Decision 4 — Separate `job_assignments` Table with Soft Unassignment History

- **Chose:** A dedicated `job_assignments` join table containing `assigned_by_id`, `assigned_at`, `unassigned_by_id`, `unassigned_at`, and a PostgreSQL partial unique index `(job_id, technician_id) WHERE unassigned_at IS NULL`.
- **Rejected:** Storing `technicianIds UUID[]` directly on `jobs`, or deleting join rows when a technician is unassigned.
- **Why:** An array column cannot enforce foreign-key integrity, makes conflict queries awkward, and loses assignment history. Deleting join rows destroys who assigned/unassigned a technician and when. Keeping rows with `unassigned_at` preserves full assignment history while the partial unique index prevents duplicate active assignments and still allows re-assigning a previously removed technician.

---

## Decision 5 — Database-Enforced Append-Only `job_events` Timeline

- **Chose:** An append-only `job_events` table with structured `JobEventType`, `previous_status`, `new_status`, `JSONB` `metadata`, `ON DELETE RESTRICT` foreign keys, and a PostgreSQL `BEFORE UPDATE OR DELETE` trigger (`trg_job_events_append_only`) that raises an exception on mutation.
- **Rejected:** Mutable status/activity logs or relying solely on omitting `PATCH`/`DELETE` endpoints in NestJS.
- **Why:** Goal 9 requires that nothing in a job's timeline can be edited or deleted after the fact, including by dispatchers. Enforcing append-only semantics with a PostgreSQL trigger guarantees immutability even against accidental service-layer bugs or direct SQL edits, while `JSONB` metadata cleanly handles varied event payloads (assignments, parts, notes, schedule changes, completion).

---

## Decision 6 — Schedule-Versioned `late_alert_dismissals`

- **Chose:** An integer `schedule_version` on `jobs` (incremented whenever `scheduled_start_at` or `estimated_duration_minutes` changes) paired with `late_alert_dismissals` keyed by `UNIQUE (job_id, schedule_version)`.
- **Rejected:** Storing a simple `late_alert_dismissed: boolean` column on `jobs` or resetting dismissal flags imperatively on edit.
- **Why:** Goal 10 requires a dismissed alert to reappear if the job's scheduled window later changes and passes again without completion. Tying dismissals to `(job_id, schedule_version)` makes the rule declarative and auditable (keeping historical dismissals intact instead of overwriting a flag), and prevents race conditions where an old dismissal lingers on a rescheduled job.

---

## Decision 7 — Derived `scheduled_end_at` vs. Materialized `completed_at`

- **Chose:** Do **not** store a redundant `scheduled_end_at` column (compute `[scheduled_start_at, scheduled_start_at + estimated_duration_minutes)` from the two source columns), while **keeping** `completed_at` directly on `jobs`.
- **Rejected:** Persisting both `scheduled_end_at` and `estimated_duration_minutes`, or omitting `completed_at` and deriving completion timestamps from `job_events`.
- **Why:** Storing `scheduled_end_at` duplicates `scheduled_start_at + estimated_duration_minutes` and risks drift if one field is updated without the other; at ~12 technicians, interval arithmetic over a technician's active jobs is negligible. Conversely, `completed_at` is an immutable lifecycle milestone timestamp set once on completion and directly indexed (`jobs_completed_at_idx`) to serve dashboard "completed today" and 14-day chart queries cleanly.

---

## Decision 8 — Parameterized `POSTGRES_PORT` in Docker Compose

- **Chose:** Map `"${POSTGRES_PORT:-5432}:5432"` in `docker-compose.yml` (defaulting to `5432` in `.env.example`, configurable via `.env`).
- **Rejected:** Hardcoding `"5432:5432"` inside `docker-compose.yml`.
- **Why:** Workspace inspection revealed an existing host Windows `postgresql-x64-17` service already bound to port `5432`. Parameterizing the host port keeps `5432` as the clean default for fresh setups while allowing local `.env` overrides (such as `5433`) without modifying tracked repository files or interfering with host services.
