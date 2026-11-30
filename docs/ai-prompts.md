# AI prompts

This file logs the prompts actually used during development, what was produced, what was verified, and any corrections made.

---

## Session 1 — Project Foundation, Architecture & Database Design

### Prompt
Used the full Session 1 engineering specification asking the AI assistant (acting as a senior full-stack engineer and software architect) to:
1. Inspect the existing workspace, Git state, Node/pnpm/Docker/PostgreSQL versions, and supplied assignment (`README.md`) and doc templates without overwriting them.
2. Design the complete PostgreSQL schema (`users`, `jobs`, `job_assignments`, `part_usages`, `job_events`, `late_alert_dismissals`) with UUID keys, constraints, indexes, append-only timeline protection, scheduling conflict strategy, and lifecycle rules.
3. Scaffold the `pnpm` monorepo (`apps/web` with Next.js App Router + Tailwind CSS, `apps/api` with NestJS + Prisma + `GET /health`), Docker Compose PostgreSQL setup, and `.env.example`.
4. Author `docs/architecture.md`, `docs/schema.md`, `docs/plan.md`, `docs/decisions.md`, and `docs/ai-prompts.md`, and commit incrementally.

### What was generated / changed
- **Root config & environment:** `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `docker-compose.yml`, `.env.example`.
- **Frontend (`apps/web`):** Next.js 15 App Router + Tailwind CSS v4 configuration and a minimal `"Field Service Dispatch"` landing page (`src/app/page.tsx`).
- **Backend (`apps/api`):** NestJS 11 bootstrap (`src/main.ts`), `AppModule`, `common/config/env.config.ts`, `PrismaModule`/`PrismaService`, and `HealthModule` (`GET /health` checking PostgreSQL via `SELECT 1`).
- **Database (`apps/api/prisma`):** `schema.prisma` and initial SQL migration `migrations/20261201000000_init/migration.sql` (including custom `CHECK` constraints, partial unique index on active assignments, and `trg_job_events_append_only` trigger).
- **Documentation:** Populated `docs/architecture.md`, `docs/schema.md`, `docs/plan.md`, `docs/decisions.md`, and `docs/ai-prompts.md`.

### What was verified
- Inspected npm package dist-tags and peer dependencies prior to installation (`next@15.5.29`, `@nestjs/core@11.2.12`, `prisma@6.19.3`, `typescript@~5.9.3`).
- Verified `pnpm install` completed cleanly with Prisma and Tailwind native dependencies built.
- Verified `prisma validate`, `prisma generate`, and `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script` succeeded cleanly.
- Verified `pnpm typecheck`, `pnpm lint`, and `pnpm build` passed for both `apps/api` and `apps/web`.
- Verified `docker compose config --quiet` passed.
- Verified Next.js production server returned HTTP `200` containing `"Field Service Dispatch"` and NestJS API returned HTTP `503` with `{"status":"error","database":"disconnected",...}` when PostgreSQL was unreachable.

### Corrections & Environment Findings
- **Dependency version selection:** `npm view prisma version` initially resolved `latest` to prerelease `8.0.0-rc.36` and `typescript` to `7.0.2`. We explicitly pinned stable `prisma@6.19.3`, `@prisma/client@6.19.3`, and `typescript@~5.9.3` to match the stable non-prerelease constraint.
- **Host port collision & Docker daemon state:** Local inspection showed Windows service `postgresql-x64-17` already occupying port `5432` and `com.docker.service` stopped without elevated privileges. Updated `docker-compose.yml` to parameterize `${POSTGRES_PORT:-5432}:5432` (with local `.env` using `5433`) instead of hardcoding `5432`, and documented that live PostgreSQL migration execution and the connected `200 OK` `/health` check remain pending until Docker Desktop is started by the user.
- **PowerShell verification harness fixes:** Initial test commands used bash `&&` syntax (unsupported in PowerShell 5.1) and a duplicated relative path under `-WorkingDirectory "apps/web"`; both verification commands were corrected and re-run cleanly.
