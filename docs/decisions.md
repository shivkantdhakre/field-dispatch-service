# Decisions

This log records the real architectural, security, and database decisions made across Sessions 1, 2, and 2.1. Earlier entries remain intact; where Session 2.1 replaced or tightened a Session 2 implementation detail, a `**Later updated (Session 2.1):**` note is appended alongside the new decision entry.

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

---

## Decision 19 — Standardised Env Validation & Correlation-Tagged Sanitised Error Logging

- **Chose:** Align strict startup validation between `apps/api` and `apps/web` (strict `JWT_ACCESS_TTL` parsing with zero silent fallback, HTTPS requirement for non-loopback `NODE_ENV=production` `APP_ORIGIN` / `BACKEND_API_URL`, pathless `APP_ORIGIN`, 32+ char non-placeholder secrets), and emit `x-request-id` correlation headers with sanitised structured JSON logs (no raw `exception.message`, connection strings, or bearer tokens; dev-only redacted stacks) in `AllExceptionsFilter`.
- **Rejected:** Silent default TTL coercion (`?? 900`) on invalid env config, HTTP non-loopback prod URLs, or logging unredacted Prisma/library exception messages containing SQL or secrets.
- **Why:** Ensures fail-closed startup configuration across both tiers and traceable yet non-leaking incident diagnostics.
