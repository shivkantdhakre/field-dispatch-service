# Database Schema

This document describes the PostgreSQL relational schema defined in [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) and applied via:
1. [`apps/api/prisma/migrations/20261201000000_init/migration.sql`](../apps/api/prisma/migrations/20261201000000_init/migration.sql)
2. [`apps/api/prisma/migrations/20261201010000_strengthen_constraints_and_indexes/migration.sql`](../apps/api/prisma/migrations/20261201010000_strengthen_constraints_and_indexes/migration.sql)

> **Session 2 Schema Note:** **No database schema changes or new migrations were needed in Session 2.** The Session 1 schema (`users`, `jobs`, `job_assignments`, `part_usages`, `job_events`, `late_alert_dismissals`) already included all authentication columns (`email`, `password_hash`, `role`, `is_active`), job fields, `JobAssignment` relations for technician scoping, and `JobEvent` audit fields.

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

All primary keys use `UUID` with `DEFAULT gen_random_uuid()`. All timestamps use `TIMESTAMPTZ(6)` storing UTC instants; daily business reporting boundaries use `APP_TIMEZONE` (`Asia/Kolkata` by default).

### `users`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | User identifier |
| `name` | `VARCHAR(150)` | No | `chk_users_name_nonempty` | Display name |
| `email` | `VARCHAR(255)` | No | `UNIQUE`, `chk_users_email_normalized` | Login email (normalized lowercase via trim + lowercase) |
| `password_hash` | `TEXT` | No | — | Argon2id password hash (never plaintext; never returned via APIs) |
| `role` | `"UserRole"` | No | — | `DISPATCHER` or `TECHNICIAN` |
| `is_active` | `BOOLEAN` | No | `true` | Soft deactivation checked on login & every JWT-authenticated request |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ(6)` | No | Managed by Prisma `@updatedAt` | Last modification timestamp |

**Demo Seed Strategy (`apps/api/prisma/seed.ts`):** Provisions one `DISPATCHER` and one `TECHNICIAN` account using `SEED_*` environment variables (never hardcoded), hashes passwords with Argon2id, normalizes emails, and operates idempotently—updating existing accounts only when the existing `role` matches the expected role, and failing loudly on unexpected role conflicts.

### `jobs`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Job identifier |
| `customer_name` | `VARCHAR(200)` | No | `chk_jobs_customer_name_nonempty` | Customer name |
| `site_address` | `VARCHAR(500)` | No | `chk_jobs_site_address_nonempty` | Service address |
| `work_description` | `TEXT` | No | `chk_jobs_work_description_nonempty` | Scope of work (exposed as `description` in REST DTOs) |
| `priority` | `"JobPriority"` | No | `'NORMAL'` | Priority level |
| `scheduled_start_at` | `TIMESTAMPTZ(6)` | No | — | Scheduled window start (UTC) |
| `estimated_duration_minutes` | `INTEGER` | No | `chk_jobs_positive_duration` (`> 0`) | Estimated duration in minutes |
| `status` | `"JobStatus"` | No | `'UNASSIGNED'` | Current lifecycle status |
| `completion_note` | `TEXT` | Yes | Required non-empty iff `status = 'COMPLETED'` | Work summary on completion |
| `completed_at` | `TIMESTAMPTZ(6)` | Yes | Required non-null iff `status = 'COMPLETED'` | Completion timestamp |
| `archived_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` when active | Soft-archive timestamp |
| `schedule_version` | `INTEGER` | No | `1`, `chk_jobs_positive_schedule_version` (`>= 1`) | Increments when scheduled window changes |
| `created_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Dispatcher who created the job (set from authenticated actor, never client input) |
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

*(Already used in Session 2 for technician-scoped `GET /jobs` and `GET /jobs/:id` queries.)*

### `part_usages`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Part usage row identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Owning job |
| `part_name` | `VARCHAR(200)` | No | `chk_part_usages_part_name_nonempty` | Part or material description |
| `quantity` | `DECIMAL(10,2)` | No | `chk_part_usages_positive_quantity` (`> 0`) | Positive quantity used |
| `recorded_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | User who recorded the part |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Record timestamp |

### `job_events`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Event identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Target job |
| `actor_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Authenticated user who triggered event |
| `event_type` | `"JobEventType"` | No | — | Event discriminator |
| `previous_status` | `"JobStatus"` | Yes | — | Prior status |
| `new_status` | `"JobStatus"` | Yes | — | Resulting status |
| `metadata` | `JSONB` | No | `'{}'::jsonb`, `chk_job_events_metadata_is_object` | Structured JSON object payload |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Immutable event timestamp |

**Job Event Transactionality (Implemented in Session 2):** Every `JobsService` write (`create`, `update`, `archive`, `restore`) executes inside `prisma.$transaction` so the `Job` mutation and its corresponding `JobEvent` (`JOB_CREATED`, `JOB_UPDATED`, `JOB_ARCHIVED`, `JOB_RESTORED`) commit or roll back atomically. Trigger `trg_job_events_append_only` rejects any `UPDATE` or `DELETE`.

### `late_alert_dismissals`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Dismissal identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Job whose alert was dismissed |
| `schedule_version` | `INTEGER` | No | `chk_late_alert_dismissals_positive_version` (`>= 1`) | Schedule version dismissed |
| `dismissed_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Dispatcher who dismissed alert |
| `dismissed_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Dismissal timestamp |

---

## 3. Relationships

| Relationship | Cardinality | Implementation |
|---|---|---|
| `User` -> Created `Job`s | **One-to-many (1:N)** | `jobs.created_by_id -> users.id` (enforced from authenticated `DISPATCHER` JWT/DB user) |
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
1. **Unique & normalized email:** `users_email_key` (`UNIQUE`) and `chk_users_email_normalized`.
2. **Non-destructive referential integrity:** `ON DELETE RESTRICT` across all FKs.
3. **Non-empty core strings, positive values, symmetric completion:** `CHECK` constraints on `users`, `jobs`, `part_usages`, `late_alert_dismissals`, and `chk_jobs_noncompleted_clears_completion`.
4. **Single active assignment per `(job, technician)`:** Partial unique index `uq_job_assignments_active_job_technician` (`WHERE unassigned_at IS NULL`) + unassignment field pairing/chronology checks.
5. **JSONB object metadata & append-only events:** `chk_job_events_metadata_is_object` and trigger `trg_job_events_append_only`.

### Enforced by Application Code
- **Session 2 (Implemented):** Argon2id password verification, `is_active` validation on every request, RBAC (`DISPATCHER` vs. `TECHNICIAN`), technician scoping (`404` concealment), strict DTO whitelisting (`forbidNonWhitelisted`), `scheduleVersion` increments on `scheduledStartAt`/`estimatedDurationMinutes` changes, archive/restore conflict checks, and transactional `JobEvent` logging.
- **Sessions 3–5 (Planned):** Enforcing `users.role = 'TECHNICIAN'` and `is_active = true` on assignments, scheduling interval overlap checks (`FOR UPDATE` locking), lifecycle transitions, >= 1 part requirement on completion, bulk outcomes, and `APP_TIMEZONE` reporting.

---

## 5. Indexing Strategy, Denormalisation & 100x Bottlenecks

- **Indexes:** Covering unique/composite indexes for auth lookup, dispatcher non-archived queue (`(archived_at, scheduled_start_at)`), active technician assignments (`uq_job_assignments_active_job_technician`, `idx_job_assignments_active_technician`), chronological `job_events`, and all FKs (`job_assignments_unassigned_by_id_idx` included).
- **Denormalisation:** `scheduled_end_at` is intentionally derived dynamically; `jobs.completed_at` and `job_events.metadata` snapshots are intentionally materialized for reporting/timeline performance.
- **100x Bottlenecks:** Leading-wildcard `ILIKE` search (`pg_trgm` GIN needed), `job_events` growth (monthly partitioning needed), computed overlap windows (`tstzrange` + GiST needed), deep `OFFSET` pagination (keyset pagination needed), and 14-day aggregations (daily rollups needed).
