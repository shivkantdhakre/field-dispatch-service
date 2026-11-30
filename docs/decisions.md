# Decisions

This log records the real architectural, security, and database decisions made across Sessions 1 and 2. No implemented decision has been reversed; if a decision is changed in a later session, a `**Later reversed:**` note will be appended to that entry.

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

---

## Decision 12 — Global Auth Guard with Explicit `@Public()` Opt-Out & In-Memory Login Throttling

- **Chose:** Global `APP_GUARD` (`JwtAuthGuard` + `RolesGuard`) requiring explicit `@Public()` on `/health` and `/auth/login`, plus `@nestjs/throttler` (`5 req/min per IP`) on `POST /auth/login`.
- **Rejected:** Opt-in `@UseGuards(JwtAuthGuard)` per controller, or introducing Redis for distributed throttling.
- **Why:** Fail-closed guard registration prevents new endpoints from accidentally becoming public, and in-memory throttling protects login without Redis overhead (accepting that multi-instance deployments would not share counters).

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
