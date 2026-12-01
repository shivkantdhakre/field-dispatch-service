# Database Schema

This document describes the PostgreSQL relational schema defined in [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) and applied via:
1. [`apps/api/prisma/migrations/20261201000000_init/migration.sql`](../apps/api/prisma/migrations/20261201000000_init/migration.sql)
2. [`apps/api/prisma/migrations/20261201010000_strengthen_constraints_and_indexes/migration.sql`](../apps/api/prisma/migrations/20261201010000_strengthen_constraints_and_indexes/migration.sql)
3. [`apps/api/prisma/migrations/20261201020000_add_login_rate_limits/migration.sql`](../apps/api/prisma/migrations/20261201020000_add_login_rate_limits/migration.sql)
4. [`apps/api/prisma/migrations/20261201030000_add_job_event_sequence/migration.sql`](../apps/api/prisma/migrations/20261201030000_add_job_event_sequence/migration.sql)

> **Session 2–4 Schema Note:** Session 2 required no schema changes beyond Session 1 tables (`users`, `jobs`, `job_assignments`, `part_usages`, `job_events`, `late_alert_dismissals`). Session 2.1 added `login_rate_limits` (migration #3). Sessions 2.2 and 3 required zero schema migrations. Session 3.1 added per-job deterministic event sequencing (`jobs.last_event_sequence`, `job_events.event_sequence`, and unique `(job_id, event_sequence)` index `uq_job_events_job_sequence` via migration #4, wrapped in explicit `BEGIN;`/`COMMIT;` boundaries in Session 3.2). **Session 4 required zero schema migrations**, reusing `Job.status`, `Job.completionNote`, `Job.completedAt`, `PartUsage`, `JobEvent`, `JobEventService`, `uq_job_events_job_sequence`, and `trg_job_events_append_only`.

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

**Demo Seed Strategy (`apps/api/prisma/seed.ts`):** Provisions one `DISPATCHER` and one `TECHNICIAN` account using `SEED_*` environment variables (never hardcoded), hashes passwords with Argon2id, and normalizes emails. Hardened in Session 2.1 to abort when `NODE_ENV=production` unless `ALLOW_PRODUCTION_SEED=true`, fail loudly on role conflicts, preserve existing active accounts without overwriting passwords, leave deactivated accounts (`is_active = false`) inactive, and emit summary logs without passwords.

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
| `last_event_sequence` | `INTEGER` | No | `0`, `chk_jobs_nonnegative_last_event_sequence` (`>= 0`) | Monotonic per-job sequence counter allocated atomically by `JobEventService` |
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

**Soft-Unassignment & Active Query Semantics (Implemented in Session 3):**
- Rows are never physically deleted; unassignment and atomic reassignment populate `unassigned_by_id` and `unassigned_at` (`>= assigned_at`, protected against Node/PostgreSQL clock skew by reading `clock_timestamp()` inside the transaction and clamping `unassignedAt >= assignedAt`).
- Partial unique index `uq_job_assignments_active_job_technician` on `(job_id, technician_id) WHERE unassigned_at IS NULL` prevents two simultaneously active assignments for the same `(job_id, technician_id)` while permitting future re-assignment rows after soft unassignment.
- Overlap detection queries active assignments (`ja.unassigned_at IS NULL`) joined to `jobs` (`j.archived_at IS NULL AND j.status <> 'COMPLETED'`), using `idx_job_assignments_active_technician` and `job_assignments_technician_id_unassigned_at_idx`. **Overlap exclusion itself is enforced at the application transaction layer via `FOR UPDATE` row locking on `jobs` and `users`, not via a PostgreSQL `EXCLUDE` constraint.**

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
| `event_sequence` | `INTEGER` | No | `chk_job_events_positive_sequence` (`>= 1`), `UNIQUE (job_id, event_sequence)` (`uq_job_events_job_sequence`) | Authoritative monotonic per-job chronological sequence |
| `actor_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Authenticated user who triggered event |
| `event_type` | `"JobEventType"` | No | — | Event discriminator |
| `previous_status` | `"JobStatus"` | Yes | — | Prior status |
| `new_status` | `"JobStatus"` | Yes | — | Resulting status |
| `metadata` | `JSONB` | No | `'{}'::jsonb`, `chk_job_events_metadata_is_object` | Structured JSON object payload |
| `created_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Immutable event timestamp (display only; `event_sequence` is authoritative for per-job ordering) |

**Job Event Transactionality & Ordering Contract (Implemented in Sessions 2–3.1):**
- Every `JobsService` and `AssignmentsService` event write executes inside `prisma.$transaction` via [`JobEventService`](../apps/api/src/events/job-event.service.ts), which atomically increments `jobs.last_event_sequence` (`UPDATE "jobs" SET "last_event_sequence" = "last_event_sequence" + 1 WHERE "id" = $1::uuid RETURNING "last_event_sequence"`) and inserts the `JobEvent` row in the same transaction. Failed transactions roll back the counter increment automatically.
- **Per-job ordering contract:** `event_sequence` is authoritative for per-job chronology (`ORDER BY event_sequence ASC` or `DESC`). `created_at` is for display only, and random UUID `id` must never be treated as a chronological tie-breaker. Events across different jobs do not share a global sequence.
- **Historical migration limitation:** Migration `20261201030000_add_job_event_sequence` wraps all DDL, trigger toggling, historical backfill, and constraints inside explicit PostgreSQL `BEGIN;` and `COMMIT;` transaction boundaries so that temporarily disabling `trg_job_events_append_only` (to backfill pre-existing rows via `ROW_NUMBER() OVER (PARTITION BY job_id ORDER BY created_at ASC, id ASC)`) and immediately re-enabling it execute atomically; any failure rolls back the entire transaction and leaves the append-only trigger enabled. For legacy events created prior to this migration with identical `created_at` timestamps, true insertion order cannot be recovered from random UUIDs; authoritative ordering applies to all events recorded after migration #4.
- `TECHNICIAN_ASSIGNED` metadata records `assignmentId`, `technicianId`, `technicianName`, `assignedAt`, `statusChanged` (and `reassignedFromAssignmentId` / `reassignedFromTechnicianId` / `reassignedFromTechnicianName` / `reason: "reassignment"` during atomic replacement), setting `previousStatus`/`newStatus` when transitioning `UNASSIGNED -> ASSIGNED`.
- `TECHNICIAN_UNASSIGNED` metadata records `assignmentId`, `technicianId`, `technicianName`, `unassignedAt`, `remainingTechnicianCount` / `statusChanged` (or `reassignedTo*` / `reason: "reassignment"` during replacement), setting `previousStatus`/`newStatus` when reverting `ASSIGNED -> UNASSIGNED`. In atomic reassignment, `TECHNICIAN_UNASSIGNED` is recorded before `TECHNICIAN_ASSIGNED` with consecutive `event_sequence` values.
- **Session 4 events & response allowlist (via `JobEventService` + `sanitizeEventMetadata`):**
  - `STATUS_CHANGED`: emitted on `ASSIGNED -> EN_ROUTE` and `EN_ROUTE -> ON_SITE` with `previousStatus`, `newStatus`, and `{ previousStatus, newStatus }` metadata.
  - `JOB_COMPLETED`: emitted on `ON_SITE -> COMPLETED` with `previousStatus = 'ON_SITE'`, `newStatus = 'COMPLETED'`, and `{ completionNote, completedAt, partsCount }` metadata.
  - `PART_RECORDED`: emitted atomically in the same transaction as `PartUsage` insert with `{ partUsageId, partName, quantity }` (`DECIMAL(10,2)` canonical string via `toFixed(2)`).
  - `NOTE_ADDED`: emitted via `POST /jobs/:jobId/notes` with `{ note }` (trimmed `1..4000` characters) without mutating `Job.status`; no separate notes table exists and no note edit/delete endpoint is allowed.
  - All API responses serialize `job_events.metadata` through an explicit event-type-specific allowlist (`sanitizeEventMetadata`) so unknown top-level or nested keys are never exposed verbatim.
- Trigger `trg_job_events_append_only` remains active and rejects any `UPDATE` or `DELETE` on `job_events`.

### `late_alert_dismissals`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `id` | `UUID` | No | PK, `gen_random_uuid()` | Dismissal identifier |
| `job_id` | `UUID` | No | FK -> `jobs(id)` (`ON DELETE RESTRICT`) | Job whose alert was dismissed |
| `schedule_version` | `INTEGER` | No | `chk_late_alert_dismissals_positive_version` (`>= 1`) | Schedule version dismissed |
| `dismissed_by_id` | `UUID` | No | FK -> `users(id)` (`ON DELETE RESTRICT`) | Dispatcher who dismissed alert |
| `dismissed_at` | `TIMESTAMPTZ(6)` | No | `CURRENT_TIMESTAMP` | Dismissal timestamp |

### `login_rate_limits`
| Column | PostgreSQL Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `key_hash` | `VARCHAR(64)` | No | PK | HMAC-SHA256 hex digest of `ip:<clientIp>` or `acct:<email>` keyed with dedicated `LOGIN_RATE_LIMIT_HMAC_SECRET` |
| `window_started_at` | `TIMESTAMPTZ(6)` | No | — | Start instant of the active fixed rate-limit window |
| `attempt_count` | `INTEGER` | No | `chk_login_rate_limits_positive_count` (`>= 1`) | Number of login attempts recorded in current window |
| `expires_at` | `TIMESTAMPTZ(6)` | No | `chk_login_rate_limits_window_order` (`expires_at > window_started_at`), indexed | Window expiration instant used for reset and expired-row cleanup |

**Concurrency, Key Rotation & Retention (`LoginRateLimitService`):** Uses an atomic single-statement `INSERT INTO "login_rate_limits" ... ON CONFLICT ("key_hash") DO UPDATE` that resets `window_started_at`, `attempt_count`, and `expires_at` when `expires_at <= now`, and increments `attempt_count` otherwise. Keys use dedicated `LOGIN_RATE_LIMIT_HMAC_SECRET` (isolated from `JWT_ACCESS_SECRET` and `BFF_CLIENT_IP_SECRET`); rotating the secret cleanly starts new rate-limit windows without exposing user identities or requiring row re-hashing, while expired entries (`expires_at <= now`) are purged opportunistically (~20% of calls) and via explicit `cleanupExpired()`.

**Test Database Isolation & Least-Privilege Assumptions (`apps/api/test/helpers/test-db.ts`):** Automated test preparation and `TRUNCATE` execute only against validated `_test` databases with `NODE_ENV !== 'production'`, exact remote host allowlisting (`ALLOW_REMOTE_TEST_DB=true` + `TEST_DATABASE_ALLOWED_HOSTS` when non-local), and live verification via PostgreSQL catalog metadata (`current_database()`, `current_user`, `!rolsuper`, `!rolcreatedb`, `!rolcreaterole`, `!pg_is_in_recovery()`). Because managed proxies/poolers and Docker bridge NAT remap network endpoints (`inet_server_addr()` / `inet_server_port()`), host allowlisting happens at the connection-target level while live DB/role privileges are enforced against PostgreSQL itself. Dedicated test role provisioning (e.g., `dispatch_test` isolated from the dev DB via [`provision-local-test-db.ts`](../apps/api/prisma/provision-local-test-db.ts)) runs explicitly outside test suites.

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
5. **JSONB object metadata, deterministic per-job sequence & append-only events:** `chk_job_events_metadata_is_object`, `chk_jobs_nonnegative_last_event_sequence`, `chk_job_events_positive_sequence`, unique `(job_id, event_sequence)` (`uq_job_events_job_sequence`), and trigger `trg_job_events_append_only`.
6. **Valid rate-limit counters & windows:** `chk_login_rate_limits_positive_count` (`attempt_count >= 1`) and `chk_login_rate_limits_window_order` (`expires_at > window_started_at`).

### Enforced by Application Code
- **Sessions 2–4.1 (Implemented):** Argon2id password verification, `is_active` validation on every request, RBAC (`DISPATCHER` vs. `TECHNICIAN`), technician scoping (`GET /jobs`, `GET /jobs/my` non-archived active assignments, `404` concealment across job detail, lifecycle, parts, notes, and timeline endpoints), strict DTO whitelisting (`forbidNonWhitelisted`), row-level `SELECT ... FOR UPDATE` job-then-technician locking in sorted UUID order (including completion locking of active technicians so `COMPLETED` jobs release scheduling availability atomically), half-open `[start, end)` scheduling overlap validation across assignments/schedule updates/job restores, technician eligibility (`role = 'TECHNICIAN'`, `is_active = true`), atomic reassignment and Decision 14 last-technician policy, forward-only lifecycle transitions (`ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), required `expectedUpdatedAt` conflict checks (`409`) on status transitions and optional `expectedUpdatedAt` on job updates, completion gate (non-empty trimmed `completionNote` `1..4000` chars + `>= 1` persisted `PartUsage` row), decimal-safe `DECIMAL(10,2)` (`0.01..99999999.99`) part quantity parsing via `Prisma.Decimal` with newest-first (`createdAt DESC, id DESC`) pagination, immutable `NOTE_ADDED` events, `eventSequence DESC` paginated timeline reads, event-type-specific response metadata allowlist sanitization (`sanitizeEventMetadata`), descriptive-only editing on `COMPLETED` jobs (`409` on schedule changes), `scheduleVersion` increments only on non-completed schedule-window changes, archive/restore conflict checks, atomic `JobEvent` logging via `JobEventService`, PostgreSQL-backed `ip:`/`acct:` login rate limiting with dedicated `LOGIN_RATE_LIMIT_HMAC_SECRET`, and live test-role capability checks.
- **Session 5 (Planned):** Bulk assignment outcomes, search/filter/sort controls, and `APP_TIMEZONE` dashboard KPIs, 14-day chart, CSV export, and running-late alert dismissals.

---

## 5. Indexing Strategy, Denormalisation & 100x Bottlenecks

- **Indexes:** Covering unique/composite indexes for auth lookup, dispatcher non-archived queue (`(archived_at, scheduled_start_at)`), active technician assignments (`uq_job_assignments_active_job_technician`, `idx_job_assignments_active_technician`), per-job chronological `job_events` (`uq_job_events_job_sequence` on `(job_id, event_sequence)` and `(job_id, created_at, id)`), all FKs (`job_assignments_unassigned_by_id_idx` included), and `login_rate_limits_expires_at_idx` for expired rate-limit cleanup.
- **Denormalisation:** `scheduled_end_at` is intentionally derived dynamically; `jobs.completed_at` and `job_events.metadata` snapshots are intentionally materialized for reporting/timeline performance.
- **100x Bottlenecks:** Leading-wildcard `ILIKE` search (`pg_trgm` GIN needed), `job_events` growth (monthly partitioning needed), computed overlap windows (`tstzrange` + GiST needed), deep `OFFSET` pagination (keyset pagination needed), and 14-day aggregations (daily rollups needed).
