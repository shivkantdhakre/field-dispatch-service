# Database Schema

This document describes the PostgreSQL relational schema defined in [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) and applied via:
1. [`apps/api/prisma/migrations/20261201000000_init/migration.sql`](../apps/api/prisma/migrations/20261201000000_init/migration.sql)
2. [`apps/api/prisma/migrations/20261201010000_strengthen_constraints_and_indexes/migration.sql`](../apps/api/prisma/migrations/20261201010000_strengthen_constraints_and_indexes/migration.sql)

---

## 1. Enumerated Types

| PostgreSQL Enum | Values | Purpose |
|---|---|---|
| `"UserRole"` | `DISPATCHER`, `TECHNICIAN` | Role-based access classification |
| `"JobPriority"` | `LOW`, `NORMAL`, `HIGH`, `URGENT` | Dispatch queue priority sorting |
| `"JobStatus"` | `UNASSIGNED`, `ASSIGNED`, `EN_ROUTE`, `ON_SITE`, `COMPLETED` | Enforced job lifecycle state |
| `"JobEventType"` | `JOB_CREATED`, `JOB_UPDATED`, `JOB_ARCHIVED`, `JOB_RESTORED`, `TECHNICIAN_ASSIGNED`, `TECHNICIAN_UNASSIGNED`, `STATUS_CHANGED`, `PART_RECORDED`, `NOTE_ADDED`, `JOB_COMPLETED`, `SCHEDULE_CHANGED` | Immutable job timeline event classification |

---

## 2. Tables, Columns, and Data Types

All primary keys use `UUID` with `DEFAULT gen_random_uuid()`. All timestamps use `TIMESTAMPTZ(6)` storing UTC instants; daily business reporting boundaries are computed in `APP_TIMEZONE` (`Asia/Kolkata` by default).

### `users`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | User identifier |
| `name` | `VARCHAR(150)` | No | `chk_users_name_nonempty` | Display name |
| `email` | `VARCHAR(255)` | No | `UNIQUE`, `chk_users_email_normalized` | Login email (normalized lowercase) |
| `password_hash` | `TEXT` | No | — | Salted password hash (never plaintext) |
| `role` | `"UserRole"` | No | — | `DISPATCHER` or `TECHNICIAN` |
| `is_active` | `BOOLEAN` | No | `true` | Soft deactivation preserving historical refs |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ(6)` | No | Managed by Prisma `@updatedAt` | Last modification timestamp |

### `jobs`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Job identifier |
| `customer_name` | `VARCHAR(200)` | No | `chk_jobs_customer_name_nonempty` | Customer name |
| `site_address` | `VARCHAR(500)` | No | `chk_jobs_site_address_nonempty` | Service address |
| `work_description` | `TEXT` | No | `chk_jobs_work_description_nonempty` | Scope of work |
| `priority` | `"JobPriority"` | No | `'NORMAL'` | Priority level |
| `scheduled_start_at` | `TIMESTAMPTZ(6)` | No | — | Scheduled window start (UTC) |
| `estimated_duration_minutes` | `INTEGER` | No | `chk_jobs_positive_duration` (`> 0`) | Estimated duration in minutes |
| `status` | `"JobStatus"` | No | `'UNASSIGNED'` | Current lifecycle status |
| `completion_note` | `TEXT` | Yes | Required non-empty iff `status = 'COMPLETED'` | Work summary on completion |
| `completed_at` | `TIMESTAMPTZ(6)` | Yes | Required non-null iff `status = 'COMPLETED'` | Completion timestamp |
| `archived_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` when active | Soft-archive timestamp |
| `schedule_version` | `INTEGER` | No | `1`, `chk_jobs_positive_schedule_version` (`>= 1`) | Increments when schedule window changes |
| `created_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Dispatcher who created the job |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ(6)` | No | Managed by Prisma `@updatedAt` | Last modification timestamp |

### `job_assignments`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Assignment record identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Assigned job |
| `technician_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Assigned technician |
| `assigned_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Dispatcher who assigned |
| `assigned_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Assignment timestamp |
| `unassigned_by_id` | `UUID` | Yes | FK -> `users(id)` (`ON DELETE RESTRICT`) | Dispatcher who unassigned (`NULL` if active) |
| `unassigned_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` if active | Unassignment timestamp |

### `part_usages`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Part usage row identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Owning job |
| `part_name` | `VARCHAR(200)` | No | `chk_part_usages_part_name_nonempty` | Part or material description |
| `quantity` | `DECIMAL(10,2)` | No | `chk_part_usages_positive_quantity` (`> 0`) | Positive quantity used |
| `recorded_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | User who recorded the part |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Record timestamp |

**Choice of `DECIMAL(10,2)` and Historical Integrity:** Field service parts include discrete items (`1` capacitor) and fractional consumables (`1.50` m copper pipe, `2.25` lbs refrigerant); `DECIMAL(10,2)` avoids floating-point error up to `99,999,999.99`. Previously recorded part lines are **never silently updated or deleted**—any future correction mechanism would use an explicit corrective entry with an explanation, and every part insertion writes a `PART_RECORDED` `job_events` row in the same database transaction.

### `job_events`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Event identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Target job |
| `actor_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | User who triggered event |
| `event_type` | `"JobEventType"` | No | — | Event discriminator |
| `previous_status` | `"JobStatus"` | Yes | — | Prior status (for transitions) |
| `new_status` | `"JobStatus"` | Yes | — | Resulting status (for transitions) |
| `metadata` | `JSONB` | No | `'{}'::jsonb`, `chk_job_events_metadata_is_object` | Structured JSON object payload |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Immutable event timestamp |

**Append-only policy & timeline representation:** Trigger `trg_job_events_append_only` (`BEFORE UPDATE OR DELETE`) calls `prevent_job_events_mutation()` and aborts any update or delete at the database engine level. All application mutations write `job_events` inside the same database transaction as the domain change:
- `JOB_CREATED` / `JOB_UPDATED`: initial snapshot or field changes in `metadata`.
- `TECHNICIAN_ASSIGNED` / `TECHNICIAN_UNASSIGNED`: `{ "technicianId": "...", "technicianName": "..." }`.
- `STATUS_CHANGED`: `previous_status`, `new_status`, and transition context.
- `PART_RECORDED`: `{ "partUsageId": "...", "partName": "...", "quantity": "2.50" }`.
- `NOTE_ADDED`: `{ "note": "..." }`.
- `SCHEDULE_CHANGED`: `{ "previousStartAt": "...", "previousDurationMinutes": 60, "newStartAt": "...", "newDurationMinutes": 90, "scheduleVersion": 2 }`.
- `JOB_COMPLETED`: `previous_status`, `new_status = 'COMPLETED'`, `{ "completionNote": "...", "partCount": 2 }`.

### `late_alert_dismissals`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Dismissal identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Job whose alert was dismissed |
| `schedule_version` | `INTEGER` | No | `chk_late_alert_dismissals_positive_version` (`>= 1`) | Schedule version dismissed |
| `dismissed_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Dispatcher who dismissed alert |
| `dismissed_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Dismissal timestamp |

**Alert reappearance logic:** A job counts as running late when `archived_at IS NULL`, `status <> 'COMPLETED'`, `NOW() > (scheduled_start_at + make_interval(mins => estimated_duration_minutes))`, and **no** row exists in `late_alert_dismissals` matching `(jobs.id, jobs.schedule_version)`. Changing a job's schedule window increments `jobs.schedule_version`, so prior dismissals remain scoped to old versions and the alert reappears if the new window expires short of `COMPLETED`.

---

## 3. Relationships

| Relationship | Cardinality | Implementation |
|---|---|---|
| `User` -> Created `Job`s | **One-to-many (1:N)** | `jobs.created_by_id -> users.id` |
| `Job` <-> Technician (`User`) | **Many-to-many (M:N)** | `job_assignments` (`job_id`, `technician_id`) with `assigned_by_id` & `unassigned_by_id` audit refs |
| `Job` -> `PartUsage` | **One-to-many (1:N)** | `part_usages.job_id -> jobs.id` |
| `User` -> Recorded `PartUsage` | **One-to-many (1:N)** | `part_usages.recorded_by_id -> users.id` |
| `Job` -> `JobEvent` | **One-to-many (1:N)** | `job_events.job_id -> jobs.id` |
| `User` -> `JobEvent` | **One-to-many (1:N)** | `job_events.actor_id -> users.id` |
| `Job` -> `LateAlertDismissal` | **One-to-many (1:N)** | `late_alert_dismissals.job_id -> jobs.id` |
| `User` -> `LateAlertDismissal` | **One-to-many (1:N)** | `late_alert_dismissals.dismissed_by_id -> users.id` |

---

## 4. Database Constraints vs. Application-Level Business Rules

### Enforced by PostgreSQL
1. **Unique & normalized email:** `users_email_key` (`UNIQUE`) and `chk_users_email_normalized` (`email = lower(btrim(email))`).
2. **Non-destructive referential integrity:** `ON DELETE RESTRICT` across every foreign key so users and jobs with history are deactivated/archived rather than deleted.
3. **Non-empty core strings:** `NOT NULL` and `btrim(...)` length checks across `users`, `jobs`, and `part_usages`.
4. **Positive values:** `chk_jobs_positive_duration`, `chk_part_usages_positive_quantity`, `chk_jobs_positive_schedule_version`, `chk_late_alert_dismissals_positive_version`.
5. **Symmetric completion state:** `chk_jobs_completion_consistency` (`COMPLETED` requires non-empty `completion_note` and `completed_at`) and `chk_jobs_noncompleted_clears_completion` (non-completed jobs cannot hold `completed_at` or `completion_note`).
6. **Single active assignment per `(job, technician)`:** Partial unique index `uq_job_assignments_active_job_technician` on `(job_id, technician_id) WHERE unassigned_at IS NULL`.
7. **Unassignment pairing & chronology:** `chk_job_assignments_unassigned_pair` and `chk_job_assignments_chronology`.
8. **JSONB structure & idempotent alert dismissal:** `chk_job_events_metadata_is_object` (`jsonb_typeof(metadata) = 'object'`) and `UNIQUE (job_id, schedule_version)` on `late_alert_dismissals`.
9. **Append-only timeline immutability:** `trg_job_events_append_only` (`BEFORE UPDATE OR DELETE`) blocking mutations in PostgreSQL.

### Enforced by Application Code (Sessions 2–6)
1. **Role validation on assignment (`users.role = 'TECHNICIAN'` and `is_active = true`):** Foreign keys reference `users.id` broadly, so the assignment transaction verifies target users are active technicians (`SELECT ... WHERE role = 'TECHNICIAN' AND is_active = true ... FOR UPDATE`).
2. **RBAC & ownership scoping:** Only `DISPATCHER` creates/edits/archives/restores jobs, assigns/unassigns technicians, dismisses alerts, or exports CSV; `TECHNICIAN` views/acts only on actively assigned jobs.
3. **Lifecycle transitions & last-technician unassignment policy:** State machine checks (`UNASSIGNED -> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), blocking last-technician removal on `EN_ROUTE`/`ON_SITE` until replacement is assigned, and reverting `ASSIGNED` -> `UNASSIGNED` when last technician is removed.
4. **Minimum one `part_usages` row on completion:** Checked transactionally before marking `COMPLETED` (PostgreSQL row `CHECK` constraints cannot query child tables).
5. **Parts recorded only prior to completion & no silent edits/deletes:** Enforced by API endpoints (`status <> 'COMPLETED'`).
6. **Transactional scheduling overlap validation, bulk per-job outcomes, and timezone-aware reporting (`APP_TIMEZONE`).**

### Note on Prisma + Custom SQL Migrations
PostgreSQL partial unique indexes, `CHECK` constraints, and triggers live in SQL migrations because Prisma Schema Language cannot declare them natively. Both `prisma migrate status` and `prisma migrate diff --from-schema-datasource` verify zero schema drift; future migrations should use `prisma migrate dev --create-only` and inspect generated SQL before applying so custom indexes are never dropped.

---

## 5. Indexing Strategy

| Table | Index | Purpose |
|---|---|---|
| `users` | `users_email_key` (`UNIQUE`), `users_role_is_active_idx` | Auth lookup & active technician listing |
| `jobs` | `jobs_archived_at_scheduled_start_at_idx`, `jobs_archived_at_status_scheduled_start_at_idx`, `jobs_archived_at_priority_scheduled_start_at_idx` | Default dispatch queue filtering, sorting, and running-late scans |
| `jobs` | `jobs_completed_at_idx`, `jobs_created_by_id_idx` | Dashboard 14-day/today metrics & creator FK |
| `job_assignments` | `uq_job_assignments_active_job_technician` (`UNIQUE`, `WHERE unassigned_at IS NULL`), `idx_job_assignments_active_technician` (`WHERE unassigned_at IS NULL`) | Single active assignment invariant, fast conflict queries, and technician "My Jobs" lookup |
| `job_assignments` | `job_assignments_job_id_unassigned_at_idx`, `job_assignments_technician_id_unassigned_at_idx`, `job_assignments_assigned_by_id_idx`, `job_assignments_unassigned_by_id_idx` | Full assignment history & FK coverage |
| `part_usages` | `part_usages_job_id_created_at_idx`, `part_usages_recorded_by_id_idx` | Ordered parts per job & FK coverage |
| `job_events` | `job_events_job_id_created_at_id_idx`, `job_events_actor_id_created_at_idx`, `job_events_event_type_created_at_idx` | Chronological timeline & audit queries |
| `late_alert_dismissals` | `late_alert_dismissals_job_id_schedule_version_key` (`UNIQUE`), `late_alert_dismissals_dismissed_by_id_idx` | Active late-alert suppression & FK coverage |

---

## 6. Intentional Denormalisation (and Deliberate Normalization)

- **Deliberately normalized (`scheduled_end_at` NOT stored):** Only `scheduled_start_at` and `estimated_duration_minutes` are persisted so schedule updates have a single source of truth without drift.
- **Intentionally denormalised (`jobs.completed_at`):** Persisted on `jobs` alongside `JOB_COMPLETED` in `job_events` so dashboard headline KPIs and 14-day completion counts use an indexed range scan on `jobs(completed_at)` without scanning `job_events`.
- **Intentionally snapshotted (`job_events.metadata`):** Captures point-in-time context (e.g., technician or part details at event creation) so timelines remain readable even if names change.

---

## 7. Likely Bottlenecks at 100x Data Volume

At 100x scale (~1,200 technicians, ~5,000+ jobs/day, ~15M+ `job_events`/year):
1. **Leading-wildcard `ILIKE '%term%'` searches** on `customer_name`/`site_address` -> mitigate with `pg_trgm` GIN indexes or `tsvector`.
2. **`job_events` growth** -> mitigate with monthly/yearly `created_at` range partitioning.
3. **Computed overlap interval arithmetic** -> mitigate with a `GENERATED ALWAYS AS (tstzrange(...)) STORED` column and GiST index.
4. **Deep `OFFSET` pagination + exact `COUNT(*)`** -> mitigate with keyset/cursor pagination.
5. **Repeated 14-day dashboard aggregations across timezone buckets** -> mitigate with daily rollup tables or short-TTL caching.
