# AI prompts

This file logs the prompts actually used during development in chronological order, what was produced, what was corrected, and what required manual verification.

---

## 1. Session 1 — Initial Foundation, Architecture & Database Design

### Prompt
Requested Session 1 project setup:
1. Inspect workspace, Git, Node/pnpm/Docker/PostgreSQL versions, and preserve `README.md` and `SUBMISSION.md`.
2. Design the complete PostgreSQL schema (`users`, `jobs`, `job_assignments`, `part_usages`, `job_events`, `late_alert_dismissals`) and lifecycle/scheduling design.
3. Scaffold the `pnpm` monorepo (`apps/web` Next.js App Router + Tailwind CSS, `apps/api` NestJS + Prisma + `GET /health`), Docker Compose PostgreSQL, and `.env.example`.
4. Populate `docs/*.md` and create incremental Git commits.

### What was generated / changed
- Monorepo scaffolding (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`), `apps/web`, `apps/api` (`PrismaModule`, `HealthModule`, `env.config.ts`), `docker-compose.yml`, `.env.example`, `schema.prisma`, initial migration `20261201000000_init/migration.sql`, initial `docs/*.md`, and 6 Git commits (`bbd4220`..`f9bd9e4`).

### What was corrected / manually verified
- **Dependency selection:** Pinned stable `prisma@6.19.3`, `@prisma/client@6.19.3`, `next@15.5.29`, `@nestjs/core@^11.2.12`, and `typescript@~5.9.3` instead of prerelease `prisma@8.0.0-rc.36` and `typescript@7.0.2`.
- **Host port collision & Docker blocker:** Detected Windows `postgresql-x64-17` on port `5432` and `com.docker.service` stopped. Configured `${POSTGRES_PORT:-5432}:5432` in `docker-compose.yml` (local `.env` on `5433`).

---

## 2. Session 1 — Monorepo Prisma `.env` Diagnostic (`P1012`)

### Prompt
Asked why running `pnpm --filter api exec prisma migrate status` failed with `Error code: P1012: Environment variable not found: DATABASE_URL` and `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL Command "prisma" not found`.

### What was generated / verified
- Verified that `pnpm --filter api` executes from `apps/api` while `.env` lives at the repo root, and explained `dotenv -e ../../.env --` usage.

---

## 3. Session 1 Finalisation — Engineering Audit, Corrections & Database Verification

### Prompt
Requested full Session 1 audit: strengthen database constraints, finalise scheduling concurrency, last-tech unassignment policy, Vercel/Render auth architecture, and `APP_TIMEZONE=Asia/Kolkata`, verify live PostgreSQL migrations/constraints/triggers, update docs, and commit cleanly.

### What was generated / changed
- Added `APP_TIMEZONE` and strict `DATABASE_URL` validation (`env.config.ts`), `prisma:status` scripts, ESLint 9 flat config (`eslint .`), second migration `20261201010000_strengthen_constraints_and_indexes` (`chk_jobs_noncompleted_clears_completion`, `chk_job_events_metadata_is_object`, `job_assignments_unassigned_by_id_idx`), and updated `docs/*.md` across commits `962a6cb`..`402b121`.

### What was corrected & manually verified
- Confirmed `field_service_dispatch_postgres` healthy on `5433`, both migrations applied, `prisma migrate diff` empty, rolled-back SQL test confirming `trg_job_events_append_only`, `uq_job_assignments_active_job_technician`, and `CHECK` constraints, plus clean `pnpm prisma:generate` and `pnpm build` after stopping `pnpm dev`.

---

## 4. Session 2 — Secure Authentication, Role-Based Authorization & Core Job Management

### Prompt
Requested Session 2 implementation without adding Session 3+ features:
1. Inspect completed Session 1 codebase and docs (preserving user time entry in `docs/plan.md`).
2. Implement Argon2id authentication (`POST /auth/login`, `GET /auth/me`, `POST /auth/logout`), short-lived JWT (`15m`), live PostgreSQL active/role validation on every request, 5/min IP rate limiting on login, global `JwtAuthGuard` + `@Public()` opt-out + `RolesGuard`, and centralised `AllExceptionsFilter`.
3. Implement idempotent env-driven demo user seeding (`prisma/seed.ts`) for one Dispatcher and one Technician (no public registration).
4. Implement explicit Next.js same-origin BFF routes (`/api/auth/*`, `/api/jobs*`) with `HttpOnly`/`Secure`/`SameSite=Lax` cookies, `Origin`/`Referer` CSRF protection, `no-store` caching, and `BACKEND_API_URL` kept server-side.
5. Implement `JobsModule` (`POST /jobs`, server-paginated `GET /jobs`, `GET /jobs/:id` with technician `404` concealment, `PATCH /jobs/:id` with whitelist & `scheduleVersion` handling, `POST /jobs/:id/archive`, `POST /jobs/:id/restore`, and transactional `JobEvent` logging) plus Next.js UI screens (`/login`, authenticated `AppShell`, `/dashboard`, `/jobs`, `/jobs/new`, `/jobs/[id]`, `/jobs/[id]/edit`).
6. Write unit + PostgreSQL integration tests, update all docs + `SUBMISSION.md` stack, and commit incrementally.

### What was generated / changed
- **Backend (`apps/api`):** Installed `@nestjs/jwt@^11.0.2`, `@nestjs/passport@^11.0.5`, `passport`, `passport-jwt`, `@nestjs/throttler@^6.8.0`, `argon2@^0.45.2`, `jest@^29.7.0`, `ts-jest`, `supertest`. Updated `env.config.ts`, `.env.example`, `prisma/seed.ts`, `AllExceptionsFilter`, `UsersModule`, `AuthModule`, `JobsModule`, `AppModule`, `HealthController` (`@Public()`), `jest.config.ts`, `env.config.spec.ts`, and `test/auth-rbac-jobs.e2e-spec.ts`.
- **Frontend & BFF (`apps/web`):** `server-env.ts`, `bff.ts`, `auth-server.ts`, `datetime.ts`, `types.ts`, 7 explicit `/api/**` route handlers, `AppShell`, `LoginForm`, `JobsListClient`, `JobForm`, `JobDetailActions`, `JobBadges`, and `/`, `/login`, `/dashboard`, `/jobs`, `/jobs/new`, `/jobs/[id]`, `/jobs/[id]/edit`.
- **Docs:** Updated `docs/architecture.md`, `docs/schema.md`, `docs/plan.md`, `docs/decisions.md`, `docs/ai-prompts.md`, and stack summary in `SUBMISSION.md`.

### What was corrected & manually verified
- **Argon2id native binding check:** Verified `argon2.hash` (`argon2id`) and `argon2.verify` work natively on Windows Node `v22.14.0` before coding `AuthService` and `seed.ts`.
- **Jest hook timeout (`5000ms` -> `30000ms`):** Initial `pnpm test` run failed in `beforeAll` at `5000ms` because `prepareIsolatedTestDatabase()` runs `CREATE DATABASE` + `prisma migrate deploy` + Argon2id seeding. Added `testTimeout: 30000` in `jest.config.ts` and null-guarded `afterAll` cleanup.
- **Rate-limit attempt accounting:** In the isolated `ThrottlerGuard` test, sending 2 invalid `400` payloads plus 3 invalid `401` logins consumed all 5 attempts in the 60s window, so the test's 6th request hit `429` earlier than expected—confirming `ThrottlerGuard` triggers prior to controller execution. Adjusted test sequence to verify 2 `400`s + 3 uniform `401`s + 6th `429`.
- **Next.js root `.env` server fallback:** Verified Next.js (`apps/web`) does not load `../../.env` automatically, so added `ensureMonorepoEnvLoaded()` inside server-only `server-env.ts`.
- **End-to-end BFF & SSR verification:** Verified live `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (16/16 passing), `pnpm prisma:seed` idempotency, BFF CSRF `403`, `HttpOnly` cookie issuance without `accessToken` in JSON, SSR protected pages, logout `204` cookie clearing, and technician `403` enforcement.
