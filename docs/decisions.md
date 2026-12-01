# Decisions

This log records the real architectural, security, and database decisions made across Sessions 1, 2, 2.1, 2.2, 3, 3.1, 3.2, 4, 4.1, 5, and 6. Earlier entries remain intact; where a later pass refined an existing entry, an explicit update note is appended alongside the new decision entry.

---

## Decision 1 — Modular Monolith (Next.js + NestJS) over Microservices

- **Chose:** A `pnpm` workspace monorepo with Next.js 15 (App Router + Tailwind CSS v4) in `apps/web` and a NestJS 11 REST API modular monolith in `apps/api`.
- **Rejected:** Putting all backend business logic into Next.js API routes/Server Actions, or splitting domains into microservices.
- **Why:** NestJS provides clear separation for DTO validation (`class-validator`), RBAC guards, Prisma transactions, and standalone deployment on Render alongside Next.js on Vercel without distributed-system overhead.

---

## Decision 2 — PostgreSQL over MongoDB

- **Chose:** PostgreSQL 17.
- **Rejected:** MongoDB or other document stores.
- **Why:** Concurrent scheduling row locks (`SELECT ... FOR UPDATE`), partial unique active assignments, append-only audit triggers, and relational server-side pagination/aggregations depend directly on ACID SQL capabilities.

---

## Decision 3 — Prisma 6 ORM Paired with Custom SQL Migrations

- **Chose:** `prisma@6.19.3` + `@prisma/client@6.19.3`, generating base DDL via Prisma and enforcing PostgreSQL partial indexes, `CHECK` constraints, and triggers in managed SQL migrations.
- **Rejected:** Raw SQL/Knex without schema-generated TypeScript types, or adopting `prisma@8.0.0-rc.36` prerelease / `prisma@7` driver-adapter setup.
- **Why:** Prisma 6 integrates cleanly with NestJS 11 CommonJS without prerelease risk while keeping PostgreSQL-specific invariants inside the database.

---

## Decision 4 — Separate `job_assignments` Many-to-Many Table with Soft Unassignment

- **Chose:** Dedicated `job_assignments` join table (`assigned_by_id`, `assigned_at`, `unassigned_by_id`, `unassigned_at`) with a PostgreSQL partial unique index `(job_id, technician_id) WHERE unassigned_at IS NULL`.
- **Rejected:** Storing `technician_ids UUID[]` on `jobs`, or deleting join rows upon unassignment.
- **Why:** Preserves full assignment audit history and FK integrity while guaranteeing at most one active assignment per `(job_id, technician_id)`.

---

## Decision 5 — Transaction-Safe Scheduling via Deterministic Row-Level Locking

- **Chose:** A uniform 10-step protocol inside `prisma.$transaction` (`READ COMMITTED`) locking target `jobs` rows and affected technician `users` rows in sorted UUID order via `SELECT ... FOR UPDATE`.
- **Rejected:** Non-locking `SELECT`-then-`INSERT`, `SERIALIZABLE` retries, advisory locks, or Redis distributed locks.
- **Why:** Eliminates concurrent double-booking deadlocks without external lock infrastructure for ~12 technicians.

---

## Decision 6 — Database-Enforced Append-Only `job_events` History

- **Chose:** Append-only `job_events` table with `ON DELETE RESTRICT` FKs, `chk_job_events_metadata_is_object`, and PostgreSQL trigger `trg_job_events_append_only` (`BEFORE UPDATE OR DELETE`).
- **Rejected:** Mutable activity logs or application-only edit/delete omission.
- **Why:** Guarantees immutable job audit history even against accidental code bugs or direct SQL mutations.

---

## Decision 7 — Schedule-Version-Based Late Alert Dismissals

- **Chose:** Integer `schedule_version` on `jobs` (incremented whenever `scheduled_start_at` or `estimated_duration_minutes` changes) paired with `late_alert_dismissals` keyed by `UNIQUE (job_id, schedule_version)`.
- **Rejected:** A boolean `alert_dismissed` flag on `jobs` or deleting old dismissals.
- **Why:** Allows dismissed alerts to reappear automatically if the job's schedule window changes and passes again without completion.

---

## Decision 8 — Derived `scheduled_end_at` vs. Materialized `completed_at`

- **Chose:** Derive `scheduled_end_at` dynamically while persisting `completed_at` on `jobs` (symmetrically constrained with `status = 'COMPLETED'`).
- **Rejected:** Storing redundant `scheduled_end_at`, or deriving completion dates from `job_events`.
- **Why:** Prevents schedule-window drift while keeping dashboard 14-day completion queries indexed.

---

## Decision 9 — Same-Origin Next.js BFF + `HttpOnly` Cookie Authentication

- **Chose:** Explicit same-origin Next.js BFF route handlers (`/api/auth/*`, `/api/jobs*`) storing NestJS-issued short-lived JWTs (`15m`) in `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookies, with exact `Origin`/`Referer` verification on mutating routes and `Authorization: Bearer` forwarding to `BACKEND_API_URL`.
- **Rejected:** Storing JWTs in `localStorage`/`sessionStorage`, direct cross-site `SameSite=None` browser cookies between Vercel and Render, or a wildcard open proxy.
- **Why:** Avoids XSS token theft and cross-site third-party cookie blocking while limiting BFF surface strictly to intended paths and HTTP methods.

---

## Decision 10 — Short-Lived Stateless JWT + Live Database User Reload on Every Request

- **Chose:** Sign JWTs with `15m` TTL carrying only `sub` (`user.id`), `iss`, `aud`, and reload the user (`isActive`, `role`) from PostgreSQL in `JwtStrategy.validate` on every authenticated request; implement logout by clearing the browser cookie (`204`).
- **Rejected:** Long-lived JWTs, trusting JWT `role` claims without DB verification, or adding a Redis/DB session revocation store in Session 2.
- **Why:** Deactivating an account or changing a role takes effect immediately without extra session infrastructure, accepting the explicit trade-off that a copied raw bearer token remains valid until its 15-minute expiry.

---

## Decision 11 — Argon2id Password Hashing & No Public Registration

- **Chose:** `argon2` (`argon2.argon2id`) for password hashing (verified reliable on Windows Node 22) and env-driven idempotent seeding (`prisma/seed.ts`) with zero public registration endpoints/screens.
- **Rejected:** `bcrypt` (chosen as fallback only if `argon2` failed native installation) and self-service `/register`.
- **Why:** Argon2id provides memory-hard resistance against GPU cracking, and a closed workforce dispatch tool should only provision accounts through controlled administration/seeding.
- **Later updated (Session 2.1):** Hardened `seed.ts` to refuse execution in `NODE_ENV=production` unless `ALLOW_PRODUCTION_SEED=true`, skip inactive accounts without reactivating them, leave existing active users/passwords untouched (updating missing roles only via erroring on conflict), and never log credentials (Decision 18).

---

## Decision 12 — Global Auth Guard with Explicit `@Public()` Opt-Out & In-Memory Login Throttling

- **Chose:** Global `APP_GUARD` (`JwtAuthGuard` + `RolesGuard`) requiring explicit `@Public()` on `/health` and `/auth/login`, plus `@nestjs/throttler` (`5 req/min per IP`) on `POST /auth/login`.
- **Rejected:** Opt-in `@UseGuards(JwtAuthGuard)` per controller, or introducing Redis for distributed throttling.
- **Why:** Fail-closed guard registration prevents new endpoints from accidentally becoming public, and in-memory throttling protects login without Redis overhead (accepting that multi-instance deployments would not share counters).
- **Later updated (Session 2.1):** Removed `@nestjs/throttler` on `POST /auth/login` and replaced it with PostgreSQL-backed `LoginRateLimitGuard` / `LoginRateLimitService` (`login_rate_limits`), HMAC-signed trusted BFF client-IP forwarding (`BFF_CLIENT_IP_SECRET`), and a Next.js BFF per-instance pre-check so multi-instance throttling works without Redis (Decision 16).

---

## Decision 13 — Server-Side `404` Concealment, Soft Archive & Day-1 Pagination

- **Chose:** Conceal unauthorized/unassigned technician `GET /jobs/:id` requests with `404`, soft-archive jobs via `archivedAt` (`409` on invalid repeat archive/restore), and paginate `GET /jobs` in PostgreSQL from Session 2.
- **Rejected:** `403` responses revealing foreign job existence, hard-deleting jobs, or client-side pagination.
- **Why:** Prevents resource ID enumeration, preserves immutable history, and avoids loading unbounded queues into browser memory.

---

## Decision 14 — Business Timezone (`APP_TIMEZONE`), Unassignment Policy & Parameterized `POSTGRES_PORT`

- **Chose:** Validate `APP_TIMEZONE=Asia/Kolkata` at startup with UTC `TIMESTAMPTZ` storage; revert `ASSIGNED -> UNASSIGNED` on last-tech removal while rejecting `EN_ROUTE`/`ON_SITE` last-tech removal until replaced; map `${POSTGRES_PORT:-5432}:5432` (locally `5433` due to host PG on `5432`).
- **Rejected:** Browser-local timezone assumptions, reverting active `EN_ROUTE`/`ON_SITE` jobs to `UNASSIGNED`, or hardcoding port `5432`.
- **Why:** Guarantees consistent regional daily schedules, prevents stranding active field dispatches, and keeps local Compose non-conflicting.

---

## Decision 15 — Disable Browser CORS on NestJS in Favor of Strict BFF Boundary

- **Chose:** Remove `app.enableCors(...)` from `apps/api/src/main.ts` and `CORS_ORIGIN` from env config, emitting zero `Access-Control-Allow-Origin` headers from NestJS (`x-powered-by` also disabled).
- **Rejected:** Enabling `Access-Control-Allow-Origin: APP_ORIGIN` + `credentials: true` directly on NestJS.
- **Why:** Because browser JS executes all app calls through same-origin Next.js BFF route handlers (`/api/*`) without holding JWTs, disabling browser CORS prevents frontend JS from calling NestJS directly and bypassing `HttpOnly` token isolation.

---

## Decision 16 — PostgreSQL Login Rate Limiting (`login_rate_limits`) & Signed BFF Client IP Forwarding

- **Chose:** Additive PostgreSQL table `login_rate_limits` with single-statement atomic `INSERT ... ON CONFLICT DO UPDATE`, HMAC-SHA256-hashed `ip:<clientIp>` and `acct:<normalizedEmail>` buckets (`5 req / 60s`), `BFF_CLIENT_IP_SECRET` (`HMAC-SHA256` signed `x-bff-client-ip` + `x-bff-timestamp` with 30s skew limit) from Next.js BFF, ignoring spoofable `X-Forwarded-For` unless `TRUST_PROXY_HOPS` is configured, paired with an in-memory BFF per-instance IP pre-check (`rate-limit-bff.ts`).
- **Rejected:** Introducing Redis solely for login throttling, or trusting raw `X-Forwarded-For` headers directly on NestJS.
- **Why:** Shares IP and per-account throttle state atomically across scaled API replicas using existing PostgreSQL infrastructure while blocking both raw `X-Forwarded-For` spoofing and credential stuffing across rotating proxies.
- **Later updated (Session 2.2):** Implemented bounded Express proxy trust (`TRUST_PROXY_HOPS` / `TRUST_PROXY_CIDRS`), aligned BFF proxy parsing (`rate-limit-bff.ts`), made `BFF_CLIENT_IP_SECRET` mandatory in production, and separated bucket hashing into dedicated `LOGIN_RATE_LIMIT_HMAC_SECRET` (Decisions 22–24).

---

## Decision 17 — Serialized Job Row Locking (`FOR UPDATE`), `expectedUpdatedAt` & Completed-Job Descriptive Editing

- **Chose:** Acquire row-level `SELECT "id" FROM "jobs" WHERE "id" = $1::uuid FOR UPDATE` inside `prisma.$transaction({ timeout: 10000 })` on `update`, `archive`, and `restore`, support optional `expectedUpdatedAt` optimistic concurrency validation (`409`), and permit descriptive corrections (`customerName`, `siteAddress`, `description`, `priority`) on non-archived `COMPLETED` jobs while returning `409` on schedule changes and `400` on execution fields.
- **Rejected:** Read-then-write updates without row locks, silent last-write-wins overwrites when stale `expectedUpdatedAt` is sent, or freezing all typo/address corrections after completion.
- **Why:** Prevents lost updates and stale audit events under concurrent mutations, gives UI forms optimistic conflict detection, and reflects real field operations where customer notes/addresses are corrected without mutating historical schedules or completion records.

---

## Decision 18 — Database-Target Safety Guardrails for Isolated Tests and Demo Seeding

- **Chose:** Require `_test` DB names in `test/helpers/test-db.ts` (falling back to derived `_test` when `TEST_DATABASE_URL` is omitted), refuse `NODE_ENV=production` and production-like hosts/DB names, verify `SELECT current_database()` ends with `_test` immediately prior to `TRUNCATE`, and restrict `seed.ts` so it blocks production unless `ALLOW_PRODUCTION_SEED=true`, skips `isActive: false` users, never overwrites existing active users, and never logs passwords.
- **Rejected:** Running destructive `TRUNCATE` blindly against `DATABASE_URL` or silently overwriting/reactivating existing user rows during seeding.
- **Why:** Eliminates accidental data loss in development or deployed databases during local testing and operational seed runs.
- **Later updated (Session 2.2):** Added `ALLOW_REMOTE_TEST_DB=true` + exact `TEST_DATABASE_ALLOWED_HOSTS` allowlisting and live PostgreSQL role capability verification (`!rolsuper`, `!rolcreatedb`, `!rolcreaterole`, `!pg_is_in_recovery()`), moving test DB provisioning outside Jest execution (Decisions 20–21).

---

## Decision 19 — Standardised Env Validation & Correlation-Tagged Sanitised Error Logging

- **Chose:** Align strict startup validation between `apps/api` and `apps/web` (strict `JWT_ACCESS_TTL` parsing with zero silent fallback, HTTPS requirement for non-loopback `NODE_ENV=production` `APP_ORIGIN` / `BACKEND_API_URL`, pathless `APP_ORIGIN`, 32+ char non-placeholder secrets), and emit `x-request-id` correlation headers with sanitised structured JSON logs (no raw `exception.message`, connection strings, or bearer tokens; dev-only redacted stacks) in `AllExceptionsFilter`.
- **Rejected:** Silent default TTL coercion (`?? 900`) on invalid env config, HTTP non-loopback prod URLs, or logging unredacted Prisma/library exception messages containing SQL or secrets.
- **Why:** Ensures fail-closed startup configuration across both tiers and traceable yet non-leaking incident diagnostics.
- **Later updated (Session 2.2):** Removed remaining localhost/TTL/timezone/optional-secret fallbacks when `NODE_ENV=production` and added explicit `ALLOW_LOOPBACK_HTTP_IN_PRODUCTION=true` gating for local production-mode `next start` runs (Decision 23, Decision 24).

---

## Decision 20 — Exact Remote Test Host Allowlisting (`TEST_DATABASE_ALLOWED_HOSTS`)

- **Chose:** Require `ALLOW_REMOTE_TEST_DB=true`, explicit `TEST_DATABASE_URL`, and an exact normalized hostname match in `TEST_DATABASE_ALLOWED_HOSTS` (rejecting wildcards, ports/paths, suffix spoofing, automatic remote derivation, and production hostname patterns) while keeping local loopback (`localhost`, `127.0.0.1`, `::1`) supported.
- **Rejected:** Permitting any remote database solely because its name ends in `_test`, or allowing substring/wildcard domain matches.
- **Why:** A `_test` suffix alone does not guarantee isolation from production clusters, and wildcard/substring host rules are vulnerable to hostname suffix spoofing.

---

## Decision 21 — Least-Privilege Test Database Role & External Provisioning

- **Chose:** Verify live PostgreSQL metadata (`current_database()`, `current_user`, `inet_server_addr()`, `inet_server_port()`, `pg_is_in_recovery()`, `pg_roles`) prior to test preparation and `TRUNCATE`, rejecting superuser, `CREATEDB`, `CREATEROLE`, and standby/recovery roles, while keeping privileged test DB/role provisioning (`dispatch_test` via `provision-local-test-db.ts`) strictly outside test execution.
- **Rejected:** Connecting tests with the cluster superuser/app-owner role or automatically running `CREATE DATABASE` against `/postgres` inside Jest hooks.
- **Why:** Prevents test code from accessing development/production schemas or performing cluster-wide mutations even if misconfigured, while tolerating legitimate IP/port differences introduced by managed PostgreSQL poolers or Docker bridge NAT.

---

## Decision 22 — Explicit Bounded Reverse-Proxy Trust (`TRUST_PROXY_HOPS` & `TRUST_PROXY_CIDRS`)

- **Chose:** Disable Express `trust proxy` by default (`TRUST_PROXY_HOPS=0`), optionally accept a bounded integer (`1..10`) or validated non-wildcard CIDR/IP allowlist via `TRUST_PROXY_CIDRS` (`net.BlockList` with `::ffff:` IPv4 normalization; mutually exclusive with hops > 0), and align Next.js BFF IP resolution (`rate-limit-bff.ts`) with Vercel edge headers (`VERCEL=1`) or right-to-left `TRUST_PROXY_HOPS` parsing rather than trusting raw `X-Forwarded-For` left-most entries or `app.set('trust proxy', true)`.
- **Rejected:** Blanket `app.set('trust proxy', true)`, undocumented `TRUST_PROXY=true`, or hardcoding unverified Render/Vercel proxy IP ranges.
- **Why:** Prevents direct callers from spoofing client IP rate-limit buckets via arbitrary `X-Forwarded-For` headers without inventing or assuming unstable cloud provider edge ranges.

---

## Decision 23 — Mandatory Production BFF Signing Secret (`BFF_CLIENT_IP_SECRET`)

- **Chose:** Require `BFF_CLIENT_IP_SECRET` (`>= 32` chars, non-placeholder, distinct from `JWT_ACCESS_SECRET` and `LOGIN_RATE_LIMIT_HMAC_SECRET`) to be explicitly configured in both NestJS API and Next.js BFF whenever `NODE_ENV=production`, while allowing omitted/local config in non-production.
- **Rejected:** Leaving `BFF_CLIENT_IP_SECRET` optional in production (which would silently drop signed client-IP forwarding if omitted on Vercel or Render).
- **Why:** Guarantees BFF-to-API client identity authentication fails closed in deployed environments.

---

## Decision 24 — Separate Login Rate-Limit HMAC Secret (`LOGIN_RATE_LIMIT_HMAC_SECRET`)

- **Chose:** Hash `ip:<clientIp>` and `acct:<normalizedEmail>` buckets in `login_rate_limits` using dedicated `LOGIN_RATE_LIMIT_HMAC_SECRET` (`>= 32` chars, distinct from `JWT_ACCESS_SECRET` and `BFF_CLIENT_IP_SECRET`, mandatory in production, ephemeral process-local key in non-prod only when omitted), accepting that rotating the secret resets temporary rate-limit windows cleanly without re-hashing or mapping old hashes to user identities.
- **Rejected:** Reusing `JWT_ACCESS_SECRET` for rate-limit key derivation, or adding Redis solely for ephemeral throttling counters.
- **Why:** Eliminates unnecessary cryptographic key reuse across JWT signing, BFF IP authentication, and PostgreSQL rate-limit storage.

---

## Decision 25 — Production Configuration Fail-Closed (No Silent Localhost/Default Inheritance)

- **Chose:** Refuse `NODE_ENV=production` startup/runtime execution unless `DATABASE_URL` (API), `BACKEND_API_URL` (BFF), `APP_ORIGIN`, `JWT_ACCESS_SECRET` (API), `JWT_ACCESS_TTL`, `APP_TIMEZONE`, `BFF_CLIENT_IP_SECRET`, and `LOGIN_RATE_LIMIT_HMAC_SECRET` are explicitly valid, with non-loopback `https://` enforcement and explicit `ALLOW_LOOPBACK_HTTP_IN_PRODUCTION=true` opt-in for local `next start` checks.
- **Rejected:** Silently falling back to `http://localhost:3000`, `15m`, or `Asia/Kolkata` in production mode.
- **Why:** Prevents misconfigured cloud deployments from booting with development origins or weak defaults.

---

## Decision 26 — Half-Open UTC Schedule Intervals `[start, end)` & Derived End Time

- **Chose:** Define every job's scheduled interval as the half-open UTC range `[scheduledStartAt, scheduledStartAt + estimatedDurationMinutes)`, comparing overlaps via `existingStart < candidateEnd AND existingEnd > candidateStart` with explicit UTC ISO strings cast to `::timestamptz` in SQL, and keeping `scheduledEndAt` derived rather than adding a persisted column.
- **Rejected:** Closed intervals `[start, end]` (which would forbid back-to-back jobs like 09:00–10:00 and 10:00–11:00), comparing local-timezone strings or calendar dates, or storing a redundant `scheduled_end_at` column.
- **Why:** Back-to-back field appointments are standard in dispatch operations, UTC ISO `::timestamptz` binding avoids PostgreSQL session-`TimeZone` conversion drift, and keeping `scheduledEndAt` derived eliminates schedule-window synchronization bugs.
- **Trade-off:** Computed end times require SQL expression evaluation (`scheduled_start_at + estimated_duration_minutes * INTERVAL '1 minute'`) instead of a direct stored-column index, which is fast at ~12 technicians and can later move to a generated `tstzrange` + GiST exclusion if scale grows 100x.

---

## Decision 27 — Deterministic Job-Then-Technician `FOR UPDATE` Row-Lock Ordering

- **Chose:** Execute every assignment mutation (`assign`, `unassign`, `reassign`), assigned schedule update (`JobsService.update()`), and assigned job restore (`JobsService.restore()`) inside `prisma.$transaction` (`READ COMMITTED`, `10_000 ms` timeout) acquiring PostgreSQL `SELECT ... FOR UPDATE` row locks strictly in ascending UUID order: target `jobs` rows first, then affected `users` rows (`WHERE "id" = ANY($1::uuid[]) ORDER BY "id" ASC FOR UPDATE`), using each technician's `users` row as the serialization point across concurrent operations touching different jobs.
- **Rejected:** Locking `jobs` alone (which cannot prevent two concurrent transactions on different jobs from assigning the same technician simultaneously), locking technician rows before job rows, `SERIALIZABLE` retry loops, PostgreSQL advisory locks, or Redis locks.
- **Why:** Locking a technician's `users` row serializes all concurrent bookings, reassignments, schedule edits, and restores for that technician under `READ COMMITTED` without external lock services, while the strict job-then-technician sorted-UUID lock hierarchy prevents deadlocks even under opposite-order concurrent reassignments.
- **Trade-off:** Competing mutations for the same technician wait briefly for the active transaction (sub-10ms typical); descriptive-only edits and schedule updates on unassigned jobs intentionally skip technician locking to avoid unnecessary contention.

---

## Decision 28 — Active Dispatch Availability Consumption Rule

- **Chose:** Count only jobs with an active assignment (`unassigned_at IS NULL`) that are non-archived (`archived_at IS NULL`), non-completed (`status <> 'COMPLETED'`), and not the candidate job itself (`id <> excludeJobId`) when checking technician availability; additionally validate active assignments on `JobsService.restore()` so restoring a previously archived non-completed assigned job cannot double-book a technician booked during archival.
- **Rejected:** Letting `COMPLETED` or archived jobs block future bookings, deleting `job_assignments` rows to clear availability, or allowing `restore()` to skip conflict checks.
- **Why:** Field technicians who finish early or whose jobs are archived must be schedulable for new dispatches without erasing historical assignment records, while validating `restore()` closes the race between archiving and re-booking.
- **Trade-off:** Once a job is `COMPLETED` or archived, its historical assignments remain immutable in `job_assignments` for auditability while consuming zero future capacity; restoring an archived job later requires resolving any overlapping active bookings first (`409 Conflict`).

---

## Decision 29 — Assignment Eligibility, Status Policy & Atomic Reassignment

- **Chose:** Enforce a uniform HTTP policy (`404` for missing job/technician/assignment or cross-job assignment ID; `400` for malformed inputs, forged audit fields, or assigning a `DISPATCHER` user; `409` for inactive technicians, duplicate active assignments, same-technician reassignment, already-unassigned rows, archived/completed jobs, scheduling overlaps with structured `conflict`/`conflicts` payload, and removing the last technician from `EN_ROUTE`/`ON_SITE` jobs), implement reassignment as one atomic transaction (`PATCH /jobs/:jobId/assignments/:assignmentId`), and stamp `unassignedAt` using PostgreSQL `clock_timestamp()` clamped to `>= assignedAt`.
- **Rejected:** Allowing dispatchers to assign themselves or inactive users, running frontend delete-then-post reassignment calls, silently reverting `EN_ROUTE`/`ON_SITE` jobs to `UNASSIGNED`, or trusting browser timestamps (`assignedAt` / `assignedById` / `unassignedById`).
- **Why:** Preserves Decision 14 (never stranding an in-progress field job), avoids partial reassignment states if the second step fails, prevents Node-vs-PostgreSQL clock drift from tripping `chk_job_assignments_chronology`, and keeps `scheduleVersion` strictly tied to scheduled window changes rather than assignment list changes.
- **Trade-off:** Reassigning to a technician who is already actively assigned to the same job (including the same technician) is rejected with `409` rather than treated as a no-op, avoiding spurious unassign/assign audit churn.

---

## Decision 30 — Dedicated Technician `GET /jobs/my` & `/api/my-jobs` for Non-Archived "My Jobs"

- **Chose:** Introduce `GET /jobs/my` (`@Roles(UserRole.TECHNICIAN)`) and explicit Next.js BFF `GET /api/my-jobs` backing `/my-jobs` (filtering `archivedAt: null` and active `JobAssignment` for `actor.id`, using `ListMyJobsQueryDto` with only `page`/`pageSize`), while keeping Session 2's `GET /jobs` behavior intact for existing API scoping tests and redirecting technicians from `/jobs` to `/my-jobs` in the browser UI.
- **Rejected:** Mutating `GET /jobs` to drop archived assigned jobs (which would break existing Session 2 technician scoping guarantees on `GET /jobs`), or filtering out archived jobs client-side in Next.js (which would break server-side `total` pagination counts).
- **Why:** Technicians viewing their active daily queue at `/my-jobs` see only active, non-archived assigned jobs with accurate PostgreSQL pagination counts and zero ability to query another technician's queue, without regressing Session 2's `GET /jobs` contract.
- **Trade-off:** Maintains one extra narrowly scoped read route (`GET /jobs/my`) alongside `GET /jobs` (`@Get('my')` declared before `@Get(':id')` in `JobsController`).

---

## Decision 31 — Per-Job Monotonic Event Ordering (`last_event_sequence` & `event_sequence`)

- **Chose:** Add `jobs.last_event_sequence` (`INTEGER DEFAULT 0`) and `job_events.event_sequence` (`INTEGER NOT NULL`, `UNIQUE (job_id, event_sequence)` via `uq_job_events_job_sequence`) and centralize all event writes in `JobEventService.recordEvent(tx, ...)` using atomic `UPDATE "jobs" SET "last_event_sequence" = "last_event_sequence" + 1 WHERE "id" = $1::uuid RETURNING "last_event_sequence"` inside the caller's interactive transaction.
- **Rejected:** Ordering by `(created_at, id)` alone (since events in one transaction can share timestamps and random UUIDs do not reflect insertion order), sleeping between inserts, relying on millisecond timestamp differences, process-local JS counters, or a single global cross-job PostgreSQL `SEQUENCE`.
- **Why:** Atomic increment-and-return on the parent `jobs` row serializes concurrent event allocations per job across scaled API replicas, assigns consecutive sequences to multi-event transactions (such as `TECHNICIAN_UNASSIGNED` followed by `TECHNICIAN_ASSIGNED` in atomic reassignment), rolls back cleanly if event insertion fails, and avoids unnecessary cross-job contention from a global sequence.
- **Historical migration limitation & trade-off:** Migration `20261201030000_add_job_event_sequence` wraps all operations inside explicit PostgreSQL `BEGIN;` and `COMMIT;` transaction boundaries so that temporarily disabling `trg_job_events_append_only`, backfilling existing events via `ROW_NUMBER() OVER (PARTITION BY job_id ORDER BY created_at ASC, id ASC)`, enforcing sequence constraints, and re-enabling the trigger are strictly atomic (a failure mid-migration rolls back completely and leaves the trigger enabled). True insertion order for legacy pre-migration timestamp ties cannot be recovered from random UUIDs; `event_sequence` guarantees authoritative chronology for all events created after migration #4. Every new event allocation touches the parent `jobs` row inside the existing mutation transaction, so callers must continue acquiring `jobs` locks before `users` locks.

---

## Decision 32 — Forward-Only Job Lifecycle & Job-Then-Technician Completion Locking

- **Chose:** Enforce `ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED` exclusively for actively assigned `TECHNICIAN` users via `PATCH /jobs/:id/status` with mandatory `expectedUpdatedAt` optimistic concurrency (`409 Conflict` if stale), rejecting skipped/backward/same-state/terminal/archived transitions (`409`) and concealing unassigned jobs with `404`. On `ON_SITE -> COMPLETED`, acquire the `jobs` `FOR UPDATE` lock first, lock all actively assigned technician `users` rows in sorted UUID order via `SchedulingService.lockTechnicianRowsForUpdate()`, re-read active assignments, verify non-empty `completionNote` (`400`) and `>= 1` persisted `PartUsage` row (`409`), stamp `completedAt` from PostgreSQL `clock_timestamp()`, and emit `JOB_COMPLETED` via `JobEventService`.
- **Rejected:** Allowing dispatchers to execute technician lifecycle transitions, allowing completion without locking affected technician rows against concurrent scheduling assignments, or letting clients supply `completedAt` or `actorId`.
- **Why:** Locking the `jobs` row serializes concurrent lifecycle transitions and part recordings (preventing completion from observing uncommitted parts), while acquiring technician `users` locks strictly after the `jobs` lock coordinates completion availability release with concurrent `AssignmentsService` overlap checks without deadlock cycles.

---

## Decision 33 — Decimal-Safe `DECIMAL(10,2)` Parts Recording & Canonical String Serialization

- **Chose:** Validate `quantity` at the HTTP boundary (`CreatePartUsageDto` + `PartsService`) as a positive decimal string with at most 2 fractional digits within PostgreSQL `DECIMAL(10,2)` bounds (`0.01..99999999.99`), parsing via `Prisma.Decimal` without binary floating-point arithmetic, persisting inside a locked `jobs` transaction alongside an atomic `PART_RECORDED` event carrying `{ partUsageId, partName, quantity: decimal.toFixed(2) }`, and serializing `quantity` as a canonical 2-decimal string (`toFixed(2)`).
- **Rejected:** Storing JS `number` floats, adding an unrequested unit column or schema migration, or returning unformatted float strings susceptible to rounding drift.
- **Why:** Base-10 `Prisma.Decimal` parsing and canonical `toFixed(2)` serialization preserve exact PostgreSQL `NUMERIC(10,2)` precision across API responses and audit event metadata while rejecting zero, negative, excessive-precision, and out-of-range inputs (`400`).

---

## Decision 34 — Immutable Notes as `NOTE_ADDED` Events & `eventSequence DESC` Timeline API

- **Chose:** Store job notes exclusively as `JobEventType.NOTE_ADDED` events via `JobEventService` inside a locked `jobs` transaction (`POST /jobs/:jobId/notes`, trimmed `1..4000` chars, allowed for dispatchers and actively assigned technicians on non-archived jobs including `COMPLETED` jobs without altering status), expose `GET /jobs/:jobId/events` ordered authoritatively by `eventSequence DESC` (bounded pagination, default `25`, max `100`, optional `eventType` filter) with `404` technician concealment, and map known event types to safe structured text in React without raw JSON dumps or HTML injection.
- **Rejected:** Creating a separate mutable `job_notes` table, ordering timeline events by `createdAt` or UUID, exposing raw `actor.email`/`passwordHash`, or rendering unfiltered metadata/HTML.
- **Why:** Reusing `job_events` leverages PostgreSQL's `trg_job_events_append_only` trigger and `uq_job_events_job_sequence` constraint so notes and timeline events share one strictly ordered, tamper-resistant audit stream.

---

## Decision 35 — Next.js App Router BFF Slug Consistency (`/api/jobs/[id]/*`)

- **Chose:** Expose the Session 4 BFF endpoints at `apps/web/src/app/api/jobs/[id]/status`, `parts`, `notes`, and `events` reusing the existing `[id]` dynamic segment directory under `/api/jobs`, with `verifySameOriginRequest` (`403`), `isValidUuid` (`400`), `readJsonObjectBody` (`400`), `HttpOnly` cookie JWT forwarding, and `no-store` responses.
- **Rejected:** Adding sibling `/api/jobs/[jobId]/*` directories alongside `/api/jobs/[id]/*` (which Next.js 15 rejects at build time due to conflicting dynamic slug names under one parent segment) or creating an open proxy.
- **Why:** Keeps URL paths identical (`/api/jobs/<uuid>/status|parts|notes|events`) while maintaining Next.js 15 App Router compilation and strict per-route method/origin allowlisting.

---

## Decision 36 — Event-Type-Specific Timeline Metadata Allowlist Sanitization (Session 4.1)

- **Chose:** Sanitize `JobEvent.metadata` at read/response serialization time in `JobEventService` via [`sanitizeEventMetadata`](../apps/api/src/events/event-metadata.sanitizer.ts), enforcing strict per-`JobEventType` field allowlists, strict primitive checks, and nested object validation (including `JOB_UPDATED.changes` before/after field pairs), stripping unknown top-level and nested properties rather than returning raw JSONB objects.
- **Rejected:** Returning unvalidated `metadata` objects from Prisma JSONB columns directly to API clients or breaking internal transaction test payloads at write boundaries.
- **Why:** Guarantees API consumers (`GET /jobs/:jobId/events`, `POST /jobs/:jobId/notes`) never receive leaked secrets, unexpected properties, or malformed nested structures even if historical or externally injected database rows contain extra keys, without altering existing append-only rows.

---

## Decision 37 — Newest-First Parts Pagination & Incremental "Load older" Controls (Session 4.1)

- **Chose:** Order `GET /jobs/:jobId/parts` by `createdAt DESC, id DESC` (consistent with `GET /jobs/:jobId/events` newest-first page 1 semantics), keep bounded pagination (`pageSize = 25` in UI, `max 100` in API), implement incremental `Load older parts` / `Load older notes` fetching with duplicate-free ID merging, chronological UI display ordering (`createdAt ASC, id ASC` for parts; `eventSequence ASC` for notes), inline retry recovery, and reset-to-page-1 refresh on new submissions without page reloads.
- **Rejected:** Loading a single hard-capped `pageSize=100` batch (which silently omitted items beyond 100) or sorting `GET /jobs/:jobId/parts` ascending (which would push newly recorded parts off Page 1 once `total > pageSize`).
- **Why:** Ensures jobs with `>100` parts or notes can be browsed completely without missing or duplicated records while newly added entries appear immediately on Page 1.

---

## Decision 38 — Ephemeral PostgreSQL 17 GitHub Actions CI Pipeline (Session 4.1)

- **Chose:** Run automated verification in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) on pushes to `main` and pull requests using Node.js 22, pnpm `10.6.5`, an ephemeral `postgres:17-alpine` service container, dynamically generated random non-production test secrets in a runner-local `.env`, least-privilege `_test` provisioning (`provision-local-test-db.ts`), Prisma validate/generate/migrate deploy/status, typecheck, lint, production build, full backend Jest suite, and Playwright Chromium E2E tests.
- **Rejected:** Connecting CI to external databases, storing static credentials in workflow YAML, skipping Playwright browser E2E, or bypassing least-privilege `_test` checks.
- **Why:** Reproduces the full production-build + real-PostgreSQL verification gate reproducibly in clean ephemeral CI containers.

---

## Decision 39 — Server-Side Job Search, Filtering & `APP_TIMEZONE` Half-Open Date Bounds (Session 5)

- **Chose:** Extend `ListJobsQueryDto` and `JobsService.list()` with trimmed/length-bounded case-insensitive Prisma `contains` search across `customerName`, `siteAddress`, `workDescription` plus exact UUID `id` matching, `status`, `priority`, active-assignment `technicianId` (`unassignedAt: null`), DST-safe `APP_TIMEZONE` half-open UTC date ranges `[scheduledDateFrom 00:00, nextDay 00:00)`, and allowlisted sorting (`scheduledStartAt`, `customerName`, `createdAt`, `updatedAt`) with deterministic `id ASC` tie-breakers, while rejecting technician `technicianId` usage (`400`) and `includeArchived` (`403`).
- **Rejected:** Loading full queues into React for client-side filtering, interpolating raw client sort/search strings into SQL, or changing `GET /jobs` technician scoping in ways that break existing Session 2 contracts.
- **Why:** Keeps pagination counts accurate in PostgreSQL, eliminates SQL injection vectors, handles UTC midnight offsets cleanly in `Asia/Kolkata`, and preserves technician isolation.

---

## Decision 40 — Dispatcher Dashboard KPI Definitions, PostgreSQL Aggregation & Technician Workspace Privacy (Session 5)

- **Chose:** Implement `GET /dashboard/summary` (`DISPATCHER`-only) computing operational KPIs (`activeJobs`: non-archived non-completed; `unassignedJobs`: non-archived `UNASSIGNED`; `inProgressJobs`: non-archived `EN_ROUTE`/`ON_SITE`; `completedToday`: `completed_at` within the current `APP_TIMEZONE` calendar day determined by PostgreSQL `clock_timestamp()`; `lateJobs`: shared `LateAlertsService.countActiveLateAlerts()`), 5-status non-archived breakdown, `LEFT JOIN` active technician workload (`COUNT(DISTINCT j.id)` excluding archived/completed jobs and omitting emails/hashes), and 14-day `completed_at` trend buckets via `AT TIME ZONE APP_TIMEZONE` over a sargable half-open UTC range, while keeping technician `/dashboard` strictly isolated to `GET /api/my-jobs`.
- **Rejected:** Downloading full job tables into NestJS/React to aggregate metrics, sharing global dashboard payloads with technician accounts, or inventing arbitrary technician capacity limits.
- **Why:** Uses existing `jobs` and `job_assignments` indexes directly in PostgreSQL, guarantees UTC-crossing completions land on the correct `APP_TIMEZONE` day, and prevents global operational data leakage to technicians.

---

## Decision 41 — Sequential Per-Job Bulk Assignment via `AssignmentsService.assign()` (Session 5)

- **Chose:** Validate request payload bounds (`1..50` unique job UUIDs, active `TECHNICIAN` eligibility) before looping, then execute `AssignmentsService.assign()` sequentially per job in request order inside `POST /jobs/bulk-assign`, capturing expected domain `HttpException`s into machine-readable per-job outcomes (`SCHEDULE_CONFLICT`, `ALREADY_ASSIGNED`, `JOB_ARCHIVED`, `JOB_COMPLETED`, `JOB_NOT_FOUND`, etc.) while rethrowing unexpected infrastructure errors (`500`).
- **Rejected:** Duplicating scheduling/locking logic in a second service, wrapping the entire batch in one all-or-nothing transaction, or dispatching concurrent parallel transactions for the same batch against the same technician.
- **Why:** Sequential per-job transactions reuse the existing 10-step sorted-UUID `FOR UPDATE` locking engine so prior committed assignments are immediately visible to later overlap checks in the same batch while failed jobs never roll back prior successes.

---

## Decision 42 — RFC 4180 Daily Dispatch CSV Export & Formula-Injection Protection (Session 5)

- **Chose:** Stream UTF-8 RFC 4180 CSV (`\r\n` line endings, proper quote escaping, `Cache-Control: no-store`, `Content-Disposition: attachment; filename="dispatch-YYYY-MM-DD.csv"`) from `GET /reports/daily-dispatch.csv` and BFF `/api/reports/daily-dispatch.csv` covering non-archived jobs (including `COMPLETED` jobs) within `[date 00:00, nextDate 00:00)` in `APP_TIMEZONE`, prefixing untrusted text cells beginning with `=`, `+`, `-`, `@`, `\t`, `\r`, or `\n` (including after leading whitespace) with `'` while leaving numeric `estimatedDurationMinutes` uncorrupted.
- **Rejected:** JSON-wrapping CSV responses in the BFF, omitting formula-injection neutralization, or altering numeric columns with apostrophe prefixes.
- **Why:** Protects spreadsheet consumers from DDE/formula execution while preserving numeric sorting and exact RFC 4180 parsing across commas, quotes, newlines, and non-ASCII UTF-8 text.

---

## Decision 43 — Derived Running-Late Alerts & Idempotent Schedule-Versioned Dismissal (Session 5)

- **Chose:** Keep `scheduledEndAt` derived dynamically (`scheduled_start_at + estimated_duration_minutes * INTERVAL '1 minute'`), evaluate lateness in PostgreSQL via `clock_timestamp() >= scheduledEndAt` for non-archived, non-completed jobs joined against `late_alert_dismissals` on `(job_id, schedule_version)`, order most-overdue first (`scheduledEndAt ASC, scheduledStartAt ASC, id ASC`), and implement `POST /late-alerts/:jobId/dismiss` using `SchedulingService.lockJobRowsForUpdate()`, exact `scheduleVersion` verification (`409 STALE_SCHEDULE_VERSION` on mismatch), and `INSERT ... ON CONFLICT ("job_id", "schedule_version") DO NOTHING` with `clock_timestamp()`.
- **Rejected:** Adding a materialized `scheduled_end_at` column or boolean `alert_dismissed` flag, comparing against API server `Date.now()`, or aborting interactive transactions with unhandled `P2002` errors on concurrent dismissals.
- **Why:** Reuses the existing `LateAlertDismissal` `(job_id, schedule_version)` constraint so schedule bumps automatically resurface alerts while concurrent/repeated dismissals execute idempotently without modifying or deleting historical dismissal records.

---

## Decision 44 — Hosted Split: Vercel (`apps/web`), Render (`apps/api`), and Neon/Supabase PostgreSQL (Session 6)

- **Chose:** Separate hosted layers matching the repository architecture: Vercel (Hobby) for Next.js App Router + same-origin BFF (`apps/web`), Render (Free Web Service in `singapore`) for the stateful NestJS REST API (`apps/api`), and Neon (PostgreSQL 17) or Supabase for managed TLS PostgreSQL.
- **Rejected:** Rewriting the NestJS API into Next.js serverless route handlers, enabling permissive cross-origin CORS on Render to skip the BFF, or paying for an always-on VPS.
- **Why:** Preserves the exact tested BFF `HttpOnly` cookie boundary, keeps persistent Prisma pooling inside NestJS, and runs completely within zero-cost free tiers in regions near `Asia/Kolkata`.
- **Trade-off:** Render's Free tier spins down after 15 minutes of inactivity (~50s cold-start latency) and shares 750 monthly compute hours, making this suitable strictly as a demonstration deployment rather than production customer traffic.

---

## Decision 45 — Session-Compatible Single `DATABASE_URL` Strategy for Prisma 6.19.3 (Session 6)

- **Chose:** Keep `apps/api/prisma/schema.prisma` configured with a single session-compatible `url = env("DATABASE_URL")` targeting Neon's direct endpoint (`sslmode=require`) or Supabase's Session Pooler (port `5432`) rather than introducing transaction-mode PgBouncer (`?pgbouncer=true`) + `directUrl` or upgrading to Prisma 7 driver adapters.
- **Rejected:** Routing NestJS runtime queries through a transaction-mode pooler (port `6543`) or adding a mandatory `DIRECT_URL` requirement across local dev and CI.
- **Why:** `apps/api` runs as a persistent Node.js server (not ephemeral edge lambdas) and depends on PostgreSQL interactive transactions and `SELECT ... FOR UPDATE` row locks (`SchedulingService`, `JobEventService`), which work reliably over a single session-compatible TLS connection alongside `prisma migrate deploy` without changing `schema.prisma` or local/CI workflows.
- **Trade-off & Cloud Observation:** Session-mode connections hold one backend PostgreSQL slot per pooled client connection, so free-tier connection limits require keeping API replica counts modest. Empirically during Session 6 Neon seeding, an initial seed execution against Neon's `-pooler` hostname triggered `Transaction API error: Transaction not found` during an interactive transaction; switching to the Neon direct endpoint resolved migration and interactive transaction execution cleanly, and re-running `seed.ts` recovered idempotently without duplicating the `6` already-created user rows.

---

## Decision 46 — Dynamic Hosting `PORT` Resolution (`PORT` -> `API_PORT` -> `3001`) and `0.0.0.0` Binding (Session 6)

- **Chose:** Add `parseTcpPort()` and `resolveApiPort()` in [`env.config.ts`](../apps/api/src/common/config/env.config.ts) to prefer valid hosting-injected `PORT` over `API_PORT` (defaulting locally to `3001`), fail closed when either configured port is invalid (`1..65535` integer), and explicitly call `app.listen(port, '0.0.0.0')` in [`main.ts`](../apps/api/src/main.ts).
- **Rejected:** Hardcoding Render's default port (`10000`), keeping `API_PORT` only (which ignores Render's dynamic `PORT`), or silently falling back to `API_PORT` when `PORT` is malformed.
- **Why:** Ensures Render's dynamic port assignment and health probes connect over `0.0.0.0:$PORT` while preserving `API_PORT` compatibility for local development, CI, and Playwright E2E harnesses (`3101`).
- **Trade-off:** Local shells that happen to have an unrelated `PORT` env variable exported will override `API_PORT` unless unset.

---

## Decision 47 — Deterministic, Transaction-Safe, Production-Guarded Demo Dataset Seeding (Session 6)

- **Chose:** Extend [`apps/api/prisma/seed.ts`](../apps/api/prisma/seed.ts) with [`demo-dataset.ts`](../apps/api/prisma/demo-dataset.ts) generating 37 realistic fictional jobs across 1 dispatcher + 5+ technicians using deterministic SHA-256 RFC 4122 UUIDs (`seedUuid`), `APP_TIMEZONE` date math (`localDateTimeToUtc` in [`timezone.util.ts`](../apps/api/src/common/utils/timezone.util.ts)), per-job interactive transactions that increment `jobs.last_event_sequence` atomically and validate metadata via `sanitizeEventMetadata`, in-memory + DB non-overlap validation, and production confirmation requiring `NODE_ENV=production`, `ALLOW_PRODUCTION_SEED=true`, exact `SEED_TARGET_DATABASE` match against both `DATABASE_URL` and live `SELECT current_database()`, plus `_test`/loopback rejection.
- **Rejected:** Loading raw SQL database dumps, auto-seeding during API startup or builds, using `TRUNCATE`/`DELETE FROM`, or keying idempotency on mutable customer names or calendar dates.
- **Why:** Guarantees repeat runs and post-crash retries never duplicate records, overwrite existing user data, reactivate inactive accounts, violate scheduling/event-sequence invariants, or accidentally target a dev/test/wrong database.
- **Trade-off:** Seeding requires explicit environment configuration (`SEED_TARGET_DATABASE`, `SEED_ADDITIONAL_TECHNICIANS`, etc.) rather than running zero-config with hardcoded passwords.

---

## Decision 48 — Externalized Public Demo Credentials via Environment Variables (Session 6)

- **Chose:** Supply dispatcher (`SEED_DISPATCHER_*`) and technician (`SEED_TECHNICIAN_*`, `SEED_ADDITIONAL_TECHNICIANS`) credentials strictly through runtime environment variables with production placeholder rejection, never printing plaintext passwords or Argon2id hashes to logs, and recording generated public demo login credentials only in `SUBMISSION.md` once the cloud database is seeded.
- **Rejected:** Hardcoding demo passwords in `seed.ts` or `.env.example`, or reusing infrastructure secrets as demo passwords.
- **Why:** Keeps repository source code free of credentials while supporting the assignment's explicit public demo login requirement.
- **Trade-off:** Operators must supply `SEED_ADDITIONAL_TECHNICIANS` JSON when executing `pnpm prisma:seed`.

---

## Decision 49 — Decoupled Production Migrations (`.github/workflows/migrate-production.yml`) & `render.yaml` Blueprint (Session 6)

- **Chose:** Define the Render API service declaratively via [`render.yaml`](../render.yaml) (repo root, `plan: free`, `region: singapore`, `/health` check, `sync: false` for external secrets) and handle production schema migrations through an explicit `workflow_dispatch`-only GitHub Actions workflow ([`.github/workflows/migrate-production.yml`](../.github/workflows/migrate-production.yml)) scoped to `main` and `environment: production` with target DB confirmation and post-deploy verification of `trg_job_events_append_only` and `uq_job_events_job_sequence`.
- **Rejected:** Running `prisma migrate deploy` inside `startCommand` or `buildCommand`, or triggering migrations automatically on pull requests/pushes.
- **Why:** Render Free web services lack pre-deploy hooks; isolating `prisma migrate deploy` to a gated manual workflow (or trusted CLI) prevents startup race conditions, accidental schema changes from untrusted branches, and silent migration skips.
- **Trade-off:** Schema changes require triggering the migration workflow (or CLI) manually before deploying dependent code.
