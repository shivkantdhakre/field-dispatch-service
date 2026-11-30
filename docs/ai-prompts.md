# AI prompts

This file logs the prompts actually used during development in chronological order, what was produced, what was corrected, and what required manual verification.

---

## 1. Session 1 — Initial Foundation, Architecture & Database Design

### Prompt
Requested Session 1 project setup:
1. Inspect the workspace, Git, Node/pnpm/Docker/PostgreSQL versions, and preserve `README.md` and `SUBMISSION.md`.
2. Design the complete PostgreSQL schema (`users`, `jobs`, `job_assignments`, `part_usages`, `job_events`, `late_alert_dismissals`) and lifecycle/scheduling design.
3. Scaffold the `pnpm` monorepo (`apps/web` Next.js App Router + Tailwind CSS, `apps/api` NestJS + Prisma + `GET /health`), Docker Compose PostgreSQL, and `.env.example`.
4. Populate `docs/*.md` and create incremental Git commits.

### What was generated / changed
- Monorepo scaffolding (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`), `apps/web`, `apps/api` (`PrismaModule`, `HealthModule`, `env.config.ts`), `docker-compose.yml`, `.env.example`, `schema.prisma`, initial migration `20261201000000_init/migration.sql`, initial `docs/*.md`, and 6 Git commits (`bbd4220`..`f9bd9e4`).

### What was corrected / manually verified
- **Dependency selection:** `npm view prisma version` resolved `latest` to prerelease `8.0.0-rc.36` and `typescript` to `7.0.2`; pinned stable `prisma@6.19.3`, `@prisma/client@6.19.3`, `next@15.5.29`, `@nestjs/core@^11.2.12`, and `typescript@~5.9.3`.
- **Host port collision & Docker blocker:** Detected Windows `postgresql-x64-17` on port `5432` and `com.docker.service` stopped. Configured `${POSTGRES_PORT:-5432}:5432` in `docker-compose.yml` (local `.env` on `5433`), verified offline `typecheck`/`lint`/`build`/Next.js `200`/API `503`, and flagged Docker DB startup as blocked pending user service start.

---

## 2. Session 1 — Monorepo Prisma `.env` Diagnostic (`P1012`)

### Prompt
Asked why running `pnpm --filter api exec prisma migrate status` failed with `Error code: P1012: Environment variable not found: DATABASE_URL` and `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL Command "prisma" not found`.

### What was generated / verified
- Verified against [apps/api/package.json](../apps/api/package.json) and [schema.prisma](../apps/api/prisma/schema.prisma) that `pnpm --filter api` runs from `apps/api` while `.env` sits at the repo root, and explained that pnpm's `Command "prisma" not found` error occurs on non-zero exit codes. Provided the `dotenv -e ../../.env --` invocation.

---

## 3. Session 1 Finalisation — Engineering Audit, Corrections & Database Verification

### Prompt
Requested a full Session 1 finalisation audit (without advancing to Session 2): audit all files, strengthen database constraints, finalise the 10-step scheduling locking protocol, last-technician unassignment rules, Vercel/Render auth boundary, and `APP_TIMEZONE=Asia/Kolkata`, verify live PostgreSQL migrations/constraints/triggers via Docker Compose, update all five `docs/*.md` files, and commit cleanly.

### What was generated / changed
- Added `APP_TIMEZONE=Asia/Kolkata` to `.env.example` and local `.env`, and updated [env.config.ts](../apps/api/src/common/config/env.config.ts) to validate both `DATABASE_URL` (`postgresql://`/`postgres://`) and IANA `APP_TIMEZONE`.
- Added `prisma:status` scripts to root [package.json](../package.json) and [apps/api/package.json](../apps/api/package.json), trimmed empty entries in CORS parsing ([main.ts](../apps/api/src/main.ts)), and updated `apps/web` linting to ESLint 9 flat config (`eslint .` with `.next` ignored) to remove the `next lint` deprecation warning.
- Added `@@index([unassignedById])` to [schema.prisma](../apps/api/prisma/schema.prisma) and created a new migration [`20261201010000_strengthen_constraints_and_indexes`](../apps/api/prisma/migrations/20261201010000_strengthen_constraints_and_indexes/migration.sql) (preserving the already-applied `20261201000000_init` migration) enforcing `chk_jobs_noncompleted_clears_completion` and `chk_job_events_metadata_is_object`.
- Updated all five `docs/*.md` files with finalised architecture, schema, decisions, plan, and prompt history.

### What was corrected & manually verified
- **Initial migration preservation:** Because `20261201000000_init` was already applied to PostgreSQL, added the new constraints and FK index as a second forward migration rather than editing `init`.
- **Live PostgreSQL & trigger verification:** Started/checked container `field_service_dispatch_postgres`, applied the second migration (`pnpm prisma:deploy`), verified `pnpm prisma:status` (`Database schema is up to date!`) and `prisma migrate diff` (empty diff), and ran a rolled-back SQL test suite confirming `trg_job_events_append_only` rejects `UPDATE`/`DELETE`, `uq_job_assignments_active_job_technician` prevents duplicate active assignments while permitting re-assignment after unassignment, and `CHECK` constraints reject invalid durations, quantities, completion states, and non-object JSONB metadata.
- **SQL test fixture & Windows lock findings:** Initial raw-SQL test hit `NOT NULL` on `users.updated_at` (expected, since Prisma `@updatedAt` supplies it at the ORM layer) and PowerShell double-quoted `$$` expansion; fixed both in the test harness. Verified `GET /health` returns HTTP `200` (`connected`), `http://localhost:3000` returns HTTP `200`, `validateEnv` rejects invalid `APP_TIMEZONE`/`DATABASE_URL`, and observed Windows `EPERM` on `pnpm prisma:generate` caused by the active `nest start --watch` process locking `query_engine-windows.dll.node`.
