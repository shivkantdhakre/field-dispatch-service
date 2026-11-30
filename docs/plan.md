# Execution Plan

## 1. Six-Session Breakdown

| Session | Focus | Key Deliverables |
|---|---|---|
| **Session 1** | Foundation & Database Design | Monorepo setup (`pnpm`, Next.js, NestJS), Docker Compose PostgreSQL, Prisma schema + custom SQL migrations, `GET /health`, architecture/schema/decisions docs, incremental Git history |
| **Session 2** | Authentication & Core Job Management | Password hashing, JWT `HttpOnly` cookie + Next.js BFF proxy, RBAC guards (`DISPATCHER` vs. `TECHNICIAN`), job CRUD + archive/restore, server-side search/filter/sort/pagination, queue & auth UI |
| **Session 3** | Technician Assignment & Scheduling Engine | 10-step transactional locking protocol (`SELECT ... FOR UPDATE` in sorted UUID order), `[start, end)` overlap validation, last-tech unassignment policy, schedule-change conflict validation, technician "My Jobs" view |
| **Session 4** | Job Lifecycle, Parts Used & Immutable History | State machine (`UNASSIGNED -> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), parts-used recording prior to completion, completion gate (note + >= 1 part), notes & timeline viewer |
| **Session 5** | Dashboard, Bulk Assignment, CSV Export & Late Alerts | Dashboard KPIs + status/technician breakdowns + 14-day chart (`APP_TIMEZONE`), bulk assignment with per-job outcomes, daily CSV export, running-late alerts + versioned dismissal & nav badge |
| **Session 6** | Seed Data, Tests, Deployment & Submission | Seed data, automated scheduling/lifecycle tests, deployment to managed Postgres + Render + Vercel, completed `SUBMISSION.md` |

---

## 2. Build Order and Rationale

1. **Foundation & relational invariants first (Session 1):** Double-booking locks, immutable history triggers, versioned alert dismissals, and timezone/auth boundaries shape every endpoint and must be locked before feature work.
2. **Auth & job management next (Session 2):** All domain endpoints require authenticated role identity and a searchable/paginated job dataset.
3. **Assignment & scheduling before lifecycle/parts (Session 3 before 4):** Lifecycle moves and technician scoping depend on active `job_assignments`.
4. **Aggregations & alerts after core workflows (Session 5):** Dashboard metrics, bulk assignment, CSV export, and late alerts compose across Sessions 2–4 models.
5. **Seed, tests, and cloud deployment last (Session 6):** End-to-end verification and final submission packaging.

---

## 3. Session 1: Objectives, Implementation & Finalisation

### Original Objectives
- Inspect existing workspace and preserve `README.md` and `SUBMISSION.md`.
- Establish `pnpm` monorepo (`apps/web`, `apps/api`) and local PostgreSQL via Docker Compose.
- Author complete Prisma schema and SQL migration(s) with constraints, indexes, and append-only trigger.
- Implement `GET /health` verifying live PostgreSQL connectivity.
- Finalise scheduling concurrency, last-technician unassignment, auth, and `APP_TIMEZONE` architecture before Session 2.
- Complete all five `docs/` files and maintain incremental Git commits.

### Actual Implementation
- Initialized `pnpm` workspace monorepo on `main` with Next.js 15 (`apps/web`), NestJS 11 (`apps/api`), and `docker-compose.yml` (`postgres:17-alpine`, persistent named volume, parameterized `${POSTGRES_PORT:-5432}:5432`).
- Created Prisma schema (`schema.prisma`) and applied two migrations:
  - `20261201000000_init`: all 6 core tables, enums, `ON DELETE RESTRICT` FKs, partial unique index `uq_job_assignments_active_job_technician`, `CHECK` constraints, and trigger `trg_job_events_append_only`.
  - `20261201010000_strengthen_constraints_and_indexes`: added `job_assignments_unassigned_by_id_idx`, `chk_jobs_noncompleted_clears_completion`, and `chk_job_events_metadata_is_object`.
- Added `APP_TIMEZONE=Asia/Kolkata` default + IANA validation and strict `DATABASE_URL` validation in `apps/api/src/common/config/env.config.ts`.
- Added `prisma:status` scripts (`dotenv -e ../../.env -- prisma migrate status`) and ESLint 9 flat-config linting (`eslint .` without deprecation warnings).
- Finalised and documented the 10-step scheduling locking protocol, last-technician unassignment rules, Vercel/Render BFF cookie auth boundary, and `APP_TIMEZONE` reporting strategy.

### Actual Verification Results
- **Docker & PostgreSQL:** `field_service_dispatch_postgres` healthy on port `5433`; both migrations applied (`pnpm prisma:deploy`, `pnpm prisma:status` -> `Database schema is up to date!`, `prisma migrate diff` -> empty diff).
- **Live PG constraint & trigger tests (executed inside rolled-back transaction):** Verified `trg_job_events_append_only` rejects `UPDATE` and `DELETE`; `uq_job_assignments_active_job_technician` blocks duplicate active assignments while allowing re-assignment after unassignment; `CHECK` constraints reject `duration <= 0`, `quantity <= 0`, non-completed `completed_at`, and non-object `metadata`.
- **Health endpoint & Web:** `GET http://localhost:3001/health` verified returning `200 OK` (`{"status":"ok","database":"connected",...}`) with Postgres up and `503 Service Unavailable` (`{"status":"error","database":"disconnected",...}`) with Postgres unreachable; `http://localhost:3000` verified returning `200` with `"Field Service Dispatch"`.
- **Checks & Builds:** `pnpm typecheck`, `pnpm lint`, `pnpm prisma:validate`, and `pnpm build:api` passed after final edits.
- **Note on active dev-server file locks:** While `pnpm dev` (`nest start --watch` PID 4464 and `next dev` PID 16932) remained running, `pnpm prisma:generate` hit Windows `EPERM` renaming `query_engine-windows.dll.node`, and `next build` was not re-run over the live `.next` dev directory (passed prior to the `eslint` config update; no web app source changed).

### What Took Longer Than Expected
- Diagnosing initial Docker Desktop engine startup failure (`com.docker.service` stopped) and resolving port `5432` contention against pre-existing Windows `postgresql-x64-17` via parameterized `POSTGRES_PORT=5433`.
- Resolving Prisma `.env` lookup inside a `pnpm` monorepo (`dotenv -e ../../.env --` and `pnpm exec --`).

### Time Tracking
- **Session 1 estimated time:** ~2 hours
- **Session 1 actual time spent:** _To be filled in by author_

### What Remains Blocked / Moves to Session 2
- **Local follow-up only:** Stop `pnpm dev` briefly and run `pnpm prisma:generate && pnpm build` to confirm zero Windows file-lock interference before starting Session 2.
- **Session 2 scope:** Password hashing, `AuthModule` + Next.js BFF cookie proxy, RBAC guards, `JobsModule` CRUD/archive/restore, and server-side queue search/filter/sort/pagination.
