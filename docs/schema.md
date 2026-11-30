# Database Schema

This document describes the PostgreSQL relational schema defined in [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) and [`apps/api/prisma/migrations/20261201000000_init/migration.sql`](../apps/api/prisma/migrations/20261201000000_init/migration.sql).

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

All primary keys use `UUID` with `DEFAULT gen_random_uuid()`. All timestamps use `TIMESTAMPTZ(6)` (UTC-safe timezone-aware timestamps).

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
| `scheduled_start_at` | `TIMESTAMPTZ(6)` | No | — | Scheduled window start |
| `estimated_duration_minutes` | `INTEGER` | No | `chk_jobs_positive_duration` (`> 0`) | Estimated duration in minutes |
| `status` | `"JobStatus"` | No | `'UNASSIGNED'` | Current lifecycle status |
| `completion_note` | `TEXT` | Yes | Required when `status = 'COMPLETED'` | Work summary on completion |
| `completed_at` | `TIMESTAMPTZ(6)` | Yes | Required when `status = 'COMPLETED'` | Completion timestamp |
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

**Choice of `DECIMAL(10,2)` for `quantity`:** Field service parts include both whole units (`1` capacitor, `2` filters) and fractional consumables (`1.50` meters of copper pipe, `2.25` lbs of refrigerant). Exact decimal arithmetic avoids IEEE-754 floating-point drift while supporting values up to `99,999,999.99` with two fractional digits.

### `job_events`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Event identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Target job |
| `actor_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | User who triggered event |
| `event_type` | `"JobEventType"` | No | — | Event discriminator |
| `previous_status` | `"JobStatus"` | Yes | — | Prior status (for transitions) |
| `new_status` | `"JobStatus"` | Yes | — | Resulting status (for transitions) |
| `metadata` | `JSONB` | No | `'{}'::jsonb` | Structured event payload |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Immutable event timestamp |

**How timeline details are represented in `job_events`:**
- `JOB_CREATED` / `JOB_UPDATED`: initial snapshot or changed field diffs in `metadata`.
- `TECHNICIAN_ASSIGNED` / `TECHNICIAN_UNASSIGNED`: `{ "technicianId": "...", "technicianName": "..." }` in `metadata`.
- `STATUS_CHANGED`: `previous_status`, `new_status`, and optional context in `metadata`.
- `PART_RECORDED`: `{ "partUsageId": "...", "partName": "...", "quantity": "2.50" }` in `metadata`.
- `NOTE_ADDED`: `{ "note": "..." }` in `metadata`.
- `SCHEDULE_CHANGED`: `{ "previousStartAt": "...", "previousDurationMinutes": 60, "newStartAt": "...", "newDurationMinutes": 90, "scheduleVersion": 2 }` in `metadata`.
- `JOB_COMPLETED`: `previous_status`, `new_status = 'COMPLETED'`, `{ "completionNote": "...", "partCount": 2 }` in `metadata`.

### `late_alert_dismissals`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Dismissal identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Job whose alert was dismissed |
| `schedule_version` | `INTEGER` | No | `chk_late_alert_dismissals_positive_version` (`>= 1`) | Schedule version dismissed |
| `dismissed_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Dispatcher who dismissed alert |
| `dismissed_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Dismissal timestamp |

**Alert reappearance logic:** A job counts as running late when `archived_at IS NULL`, `status <> 'COMPLETED'`, `NOW() > (scheduled_start_at + make_interval(mins => estimated_duration_minutes))`, and **no** row exists in `late_alert_dismissals` matching `(jobs.id, jobs.schedule_version)`. Whenever a job's schedule window changes, `jobs.schedule_version` is incremented atomically, which leaves previous dismissals tied to earlier versions and allows a fresh alert if the new window also expires short of `COMPLETED`. Note: dismissals are queue-wide per `(job_id, schedule_version)` via `UNIQUE (job_id, schedule_version)`.

---

## 3. Relationships

| Relationship | Cardinality | Implementation |
|---|---|---|
| `User` -> Created `Job`s | **One-to-many (1:N)** | `jobs.created_by_id -> users.id` |
| `Job` <-> Technician (`User`) | **Many-to-many (M:N)** | Join entity `job_assignments` (`job_id`, `technician_id`) plus assignment/unassignment audit columns (`assigned_by_id`, `unassigned_by_id`) |
| `Job` -> `PartUsage` | **One-to-many (1:N)** | `part_usages.job_id -> jobs.id` |
| `User` -> Recorded `PartUsage` | **One-to-many (1:N)** | `part_usages.recorded_by_id -> users.id` |
| `Job` -> `JobEvent` | **One-to-many (1:N)** | `job_events.job_id -> jobs.id` |
| `User` -> `JobEvent` | **One-to-many (1:N)** | `job_events.actor_id -> users.id` |
| `Job` -> `LateAlertDismissal` | **One-to-many (1:N)** | `late_alert_dismissals.job_id -> jobs.id` |
| `User` -> `LateAlertDismissal` | **One-to-many (1:N)** | `late_alert_dismissals.dismissed_by_id -> users.id` |

---

## 4. Database Constraints vs. Application-Level Business Rules

### Enforced by PostgreSQL (Data Integrity & Structural Invariants)
1. **Unique email & normalized format:** `users_email_key` (`UNIQUE`) and `chk_users_email_normalized` (`email = lower(btrim(email))`).
2. **Referential integrity without silent deletion:** Foreign keys with `ON DELETE RESTRICT` across every table so historical audit records can never be orphaned or cascade-wiped.
3. **Mandatory fields & non-empty text:** `NOT NULL` constraints and `btrim(...)` length checks on core string fields.
4. **Positive quantities & durations:** `chk_jobs_positive_duration`, `chk_part_usages_positive_quantity`, `chk_jobs_positive_schedule_version`, `chk_late_alert_dismissals_positive_version`.
5. **Single active assignment per `(job, technician)`:** Partial unique index `uq_job_assignments_active_job_technician` on `(job_id, technician_id) WHERE unassigned_at IS NULL`, allowing historical reassignments while blocking duplicate active rows.
6. **Paired unassignment fields & chronology:** `chk_job_assignments_unassigned_pair` and `chk_job_assignments_chronology`.
7. **Completion column invariant:** `chk_jobs_completion_consistency` ensures a `COMPLETED` job always has a non-empty `completion_note` and non-null `completed_at`.
8. **Idempotent versioned alert dismissal:** `UNIQUE (job_id, schedule_version)` on `late_alert_dismissals`.
9. **Append-only timeline immutability:** Trigger `trg_job_events_append_only` (`BEFORE UPDATE OR DELETE`) calls `prevent_job_events_mutation()` and raises an exception on any mutation attempt, guaranteeing immutability even outside the NestJS API.

### Enforced by Application Code (Stateful, Cross-Row, & Role Rules)
1. **Role-based authorization (RBAC):** Only `DISPATCHER` can create/edit/archive/restore jobs, assign/unassign technicians, bulk assign, dismiss alerts, or view full dispatch stats; `TECHNICIAN` can view/act only on jobs where they hold an active assignment. (PostgreSQL cannot know caller session identity without RLS/custom GUC wiring that adds complexity without benefit here.)
2. **Lifecycle transition state machine:** `UNASSIGNED -> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED` and terminal-state protection. (Validating transitions in service code produces clear domain error messages and cleanly coordinates side effects like emitting `job_events`.)
3. **Completion requirement of >= 1 `part_usages` row:** PostgreSQL row-level `CHECK` constraints cannot inspect child rows in `part_usages`, so the completion service verifies `part_usages` count inside the completion transaction.
4. **Technician scheduling overlap prevention:** `[start, end)` overlap validation across a technician's active jobs requires locking technician rows in deterministic ID order and returning informative conflict details (job ID/window), plus custom conflict handling for bulk assignments.
5. **Schedule-change validation & version bump:** Validating conflicts for assigned technicians when a window changes, incrementing `schedule_version`, and writing `SCHEDULE_CHANGED`.
6. **Bulk assignment per-job outcomes:** Returning per-job succeeded/refused details instead of aborting the whole batch requires application-level iteration with per-job transactional boundaries.
7. **Running-late calculation:** Dynamic time comparison against `NOW()` and `schedule_version` matching.

### Note on Prisma + Custom SQL Migrations
Prisma Schema Language cannot natively express PostgreSQL partial unique indexes (`WHERE unassigned_at IS NULL`), `CHECK` constraints, or triggers, so those live in [`20261201000000_init/migration.sql`](../apps/api/prisma/migrations/20261201000000_init/migration.sql). When generating subsequent migrations in future sessions, use `prisma migrate dev --create-only` and verify the generated SQL does not drop these custom objects.

---

## 5. Indexing Strategy

| Table | Index | Purpose |
|---|---|---|
| `users` | `users_email_key` (`UNIQUE`) | Login lookup & uniqueness |
| `users` | `users_role_is_active_idx` | Fast listing of active technicians for dispatchers |
| `jobs` | `jobs_archived_at_scheduled_start_at_idx` | Default non-archived dispatch queue ordered/filtered by date |
| `jobs` | `jobs_archived_at_status_scheduled_start_at_idx` | Queue status filter + running-late scans |
| `jobs` | `jobs_archived_at_priority_scheduled_start_at_idx` | Priority-sorted queue queries |
| `jobs` | `jobs_completed_at_idx` | Dashboard "completed today" & 14-day chart |
| `jobs` | `jobs_created_by_id_idx` | Creator FK lookup |
| `job_assignments` | `uq_job_assignments_active_job_technician` (`UNIQUE`, `WHERE unassigned_at IS NULL`) | Guarantees no duplicate active assignment; supports re-assignment history |
| `job_assignments` | `idx_job_assignments_active_technician` (`WHERE unassigned_at IS NULL`) | Fast conflict checks & technician "My Jobs" query |
| `job_assignments` | `job_assignments_job_id_unassigned_at_idx`, `job_assignments_technician_id_unassigned_at_idx`, `job_assignments_assigned_by_id_idx` | Assignment history & FK queries |
| `part_usages` | `part_usages_job_id_created_at_idx`, `part_usages_recorded_by_id_idx` | Ordered parts list per job & FK lookup |
| `job_events` | `job_events_job_id_created_at_id_idx` | Deterministic chronological job timeline |
| `job_events` | `job_events_actor_id_created_at_idx`, `job_events_event_type_created_at_idx` | Actor & event-type audit queries |
| `late_alert_dismissals` | `late_alert_dismissals_job_id_schedule_version_key` (`UNIQUE`), `late_alert_dismissals_dismissed_by_id_idx` | Dismissal lookup for active late-job alerts |

---

## 6. Intentional Denormalisation (and Deliberate Normalization)

- **Deliberately normalized (`scheduled_end_at` NOT stored):** We store `scheduled_start_at` and `estimated_duration_minutes` as the single source of truth instead of persisting a redundant `scheduled_end_at` column that could drift on partial updates. At ~12 technicians, computing `scheduled_start_at + make_interval(mins => estimated_duration_minutes)` per technician's active jobs is trivial.
- **Intentionally denormalised (`jobs.completed_at`):** Even though `JOB_COMPLETED` is recorded in `job_events`, persisting `completed_at` directly on `jobs` lets dashboard headline stats ("jobs completed today") and the 14-day completion chart execute a single indexed range scan on `jobs(completed_at)` without joining or filtering `job_events`.
- **Intentionally snapshotted (`job_events.metadata`):** Event metadata stores point-in-time context (such as technician name or part details when recorded) so historical timelines remain self-contained and fast to render.

---

## 7. Likely Bottlenecks at 100x Data Volume

At 100x scale (~1,200 technicians, ~5,000+ jobs/day, ~1.8M+ jobs/year, ~15M+ `job_events`/year), the first bottlenecks would be:
1. **Leading-wildcard text search (`ILIKE '%term%'`) on `jobs.customer_name` and `jobs.site_address`:** Standard B-tree indexes cannot accelerate substring `ILIKE` searches, causing sequential scans on `jobs`. **Mitigation:** Add `pg_trgm` GIN indexes (`gin_trgm_ops`) or a maintained `tsvector` full-text search index.
2. **Unbounded growth of `job_events`:** With 5–10 events per job, `job_events` grows fastest and bloats indexes. **Mitigation:** Range-partition `job_events` by `created_at` (monthly/yearly) and archive cold partitions.
3. **Computed overlap interval scans:** Computing `scheduled_start_at + make_interval(...)` on the fly prevents range-index acceleration if an organization queries wide calendar windows across thousands of active jobs. **Mitigation:** Add a PostgreSQL `GENERATED ALWAYS AS (tstzrange(scheduled_start_at, scheduled_start_at + make_interval(mins => estimated_duration_minutes), '[)')) STORED` column with a GiST index.
4. **`OFFSET` pagination + `COUNT(*)` on queue searches:** Deep page offsets and exact total counts slow down as `jobs` passes hundreds of thousands of rows. **Mitigation:** Keyset/cursor pagination or cached/estimated counts for broad unfiltered views.
5. **14-day dashboard aggregations:** Scanning active/completed rows repeatedly across every dashboard load. **Mitigation:** Maintain lightweight daily summary rollups or short-TTL caching on summary endpoints.
