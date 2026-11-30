# Execution Plan

## 1. Six-Session Breakdown

The project is split into six focused sessions so database invariants, security boundaries, and scheduling correctness are proven early before layering UI and reporting features.

| Session | Focus | Key Deliverables |
|---|---|---|
| **Session 1** | Foundation & Database Design | Monorepo setup (`pnpm`, Next.js, NestJS), Docker Compose PostgreSQL, Prisma schema + custom SQL migration, `GET /health`, architecture/schema/decisions docs, incremental Git history |
| **Session 2** | Authentication & Core Job Management | Password hashing, JWT/cookie auth, RBAC guards (`DISPATCHER` vs `TECHNICIAN`), job CRUD + archive/restore, server-side search/filter/sort/pagination, job creation/edit UI & dispatch queue |
| **Session 3** | Technician Assignment & Scheduling Engine | Transactional assignment/unassignment with deterministic `FOR UPDATE` technician row locking, `[start, end)` overlap validation, schedule-change conflict validation, technician "My Jobs" view, assignment UI |
| **Session 4** | Job Lifecycle, Parts Used & Immutable History | State machine (`UNASSIGNED -> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), parts-used CRUD prior to completion, completion requirements (note + >=1 part), notes & timeline viewer |
| **Session 5** | Dashboard, Bulk Assignment, CSV Export & Late Alerts | Dashboard KPIs + status/technician breakdowns + 14-day chart, bulk assignment with per-job outcomes, daily CSV dispatch sheet export, running-late calculation + versioned alert dismissal & nav badge |
| **Session 6** | Seed Data, Tests, Deployment & Submission | Realistic demo seed data, integration/unit tests for scheduling & lifecycle rules, deployment to managed Postgres + Render + Vercel, completed `SUBMISSION.md` |

---

## 2. Build Order and Rationale

1. **Schema & architectural boundaries first (Session 1):** Double-booking prevention (`job_assignments` partial unique index + row locking), immutable history (`job_events` append-only trigger), and versioned alert dismissal (`schedule_version`) depend directly on relational design. Locking the schema early prevents costly refactors later.
2. **Auth & job management next (Session 2):** Every subsequent endpoint depends on knowing the authenticated user's role (`DISPATCHER` vs `TECHNICIAN`) and having real jobs to query and paginate server-side.
3. **Assignment & scheduling before lifecycle/parts (Session 3 before 4):** Lifecycle progression (`ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`) and technician scoping require assignments to exist first.
4. **Aggregations & operational workflows after core workflows (Session 5):** Dashboard metrics, bulk assignment, CSV export, and running-late alerts aggregate across jobs, assignments, and schedule versions built in Sessions 2–4.
5. **Hardening & deployment last (Session 6):** End-to-end verification, realistic seed script, production deployment, and final submission review.

---

## 3. Session 1: Planned vs. Actual

### Planned for Session 1
- Inspect existing workspace and preserve `README.md` and doc templates.
- Establish `pnpm` monorepo with `apps/web` (Next.js App Router + Tailwind CSS) and `apps/api` (NestJS + Prisma).
- Configure local PostgreSQL via Docker Compose and `.env.example`.
- Design complete Prisma schema and custom SQL migration for `users`, `jobs`, `job_assignments`, `part_usages`, `job_events`, and `late_alert_dismissals`.
- Implement `GET /health` verifying database reachability.
- Complete engineering documentation and commit incrementally.

### Actually Implemented in Session 1
- Inspected local toolchain (`Node v22.14.0`, `pnpm 10.6.5`, `Docker 29.8.0`, `psql 17.5`) and preserved `README.md` and `SUBMISSION.md`.
- Initialized Git on `main` and created the `pnpm` workspace monorepo (`apps/web`, `apps/api`).
- Configured `docker-compose.yml` (`postgres:17-alpine`, persistent named volume, `pg_isready` health check, configurable `POSTGRES_PORT`) and `.env.example`.
- Authored `apps/api/prisma/schema.prisma` and initial SQL migration `apps/api/prisma/migrations/20261201000000_init/migration.sql` (generated via `prisma migrate diff` + custom partial unique index, `CHECK` constraints, and `job_events` append-only trigger).
- Implemented NestJS `PrismaModule`, `HealthModule` (`GET /health` returning `200` when connected or `503` when unreachable), `ConfigModule` env validation, and Next.js minimal `"Field Service Dispatch"` landing page.
- Verified `pnpm typecheck`, `pnpm lint`, `pnpm build`, `prisma validate`, `prisma generate`, `docker compose config --quiet`, Next.js HTTP `200` response, and NestJS `GET /health` HTTP `503` disconnected response.
- **Pending local environment verification:** Docker Desktop's Windows service (`com.docker.service`) was stopped without elevation in the local environment, so `docker compose up -d`, `prisma migrate deploy` execution against the live container, and the `200 OK` connected `/health` check are ready to run once Docker Desktop is started by the user.

### Time Tracking
- **Session 1 estimated time:** ~2 hours
- **Session 1 actual time spent:** _To be filled in by author_

---

## 4. Scope Cuts / Deferrals

No mandatory goal was cut in Session 1. All application features (auth, job CRUD, assignment, lifecycle, parts, dashboard, bulk actions, CSV export, and alerts) were intentionally deferred to Sessions 2–6 to adhere to Session 1's strict foundation scope.
