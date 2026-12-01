# Deployment & Operations Runbook

> **Scope:** Operational guide for deploying and maintaining the **Field Service Dispatch Management System** as a free-tier hosted demonstration across Managed PostgreSQL (Neon or Supabase), Render (NestJS API), and Vercel (Next.js App Router + BFF). Never commit secrets, connection strings, or service tokens to Git.

---

## 1. Provider Overview & Target Topology

| Component | Preferred Provider | Suggested Region | Free-Tier Characteristics |
|---|---|---|---|
| **Managed PostgreSQL** | Neon (PostgreSQL 17) or Supabase | Closest to `singapore` / India (e.g., AWS `ap-south-1` Mumbai or `ap-southeast-1` Singapore) | Neon suspends compute after ~5 min inactivity and wakes in seconds; Supabase pauses free projects after 7 days of inactivity. Requires TLS (`sslmode=require`). |
| **Backend API (`apps/api`)** | Render Web Service (`plan: free`) | `singapore` | 750 free instance hours/month; sleeps after 15 minutes of inactivity (~50s cold start); no pre-deploy hooks or persistent disk on Free plan. |
| **Frontend + BFF (`apps/web`)** | Vercel Hobby | Automatic global edge + serverless region near API | Serverless Next.js App Router + BFF handlers (`NODE_ENV=production`); preview deployments must be isolated from production `APP_ORIGIN` and API secrets. |

### Database Connection Strategy (Prisma 6.19.3)
- `apps/api/prisma/schema.prisma` uses `url = env("DATABASE_URL")`.
- Because `apps/api` runs as a persistent Node.js server on Render and relies heavily on PostgreSQL interactive transactions and `SELECT ... FOR UPDATE` row locks (`SchedulingService`, `JobEventService`), use a **session-compatible** TLS PostgreSQL connection string:
  - **Neon:** Use the **direct** (non-`-pooler`) endpoint (`postgresql://<user>:<pass>@<endpoint>.aws.neon.tech/<db>?sslmode=require`), which supports both Prisma runtime interactive transactions and `prisma migrate deploy` over a single `DATABASE_URL`.
  - **Supabase:** Use the **Session Pooler** (port `5432`, IPv4-accessible) rather than the Transaction Pooler (port `6543`), because transaction-mode pooling breaks session state and Prisma migrations.

---

## 2. Environment Variables & Responsibilities

Generate three distinct cryptographically random secrets (>= 32 characters, e.g. `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`). Never reuse a secret across purposes and never expose any secret via `NEXT_PUBLIC_*`.

### Render Web Service (`apps/api`)
Configured via [`render.yaml`](../render.yaml) + Render Dashboard secret prompts (`sync: false`):

| Variable | Value / Requirement | Notes |
|---|---|---|
| `NODE_ENV` | `production` | Activates fail-closed env validation |
| `NODE_VERSION` | `22` | Matches CI Node.js 22 runtime |
| `DATABASE_URL` | Managed PostgreSQL session-compatible TLS URL | Secret; keep out of Git and logs |
| `APP_TIMEZONE` | `Asia/Kolkata` | Validated IANA business timezone |
| `JWT_ACCESS_SECRET` | Unique random secret (>= 32 chars) | API-only; auto-generated or entered in Render |
| `JWT_ACCESS_TTL` | `15m` | Must match Vercel `JWT_ACCESS_TTL` |
| `APP_ORIGIN` | Exact Vercel HTTPS origin (e.g., `https://<app>.vercel.app`) | No path, query, or hash |
| `BFF_CLIENT_IP_SECRET` | Unique random secret (>= 32 chars) | Must match Vercel exactly |
| `LOGIN_RATE_LIMIT_HMAC_SECRET` | Separate unique random secret (>= 32 chars) | Must match Vercel exactly |
| `TRUST_PROXY_HOPS` | `0` (default) | Do not guess hop counts unless verified from provider logs/docs |
| `PORT` | Injected automatically by Render | `main.ts` binds `0.0.0.0:$PORT` (`API_PORT` is local fallback only) |

### Vercel Project (`apps/web`, Root Directory: `apps/web`, Node.js `22`)
Configure for **Production** environment only (do not expose production secrets to untrusted Preview deployments):

| Variable | Value / Requirement |
|---|---|
| `BACKEND_API_URL` | Exact Render HTTPS origin (e.g., `https://<service>.onrender.com`, no path/query/hash) |
| `APP_ORIGIN` | Exact Vercel HTTPS production origin (must match Render `APP_ORIGIN`) |
| `JWT_ACCESS_TTL` | `15m` |
| `APP_TIMEZONE` | `Asia/Kolkata` |
| `BFF_CLIENT_IP_SECRET` | Exact match with Render |
| `LOGIN_RATE_LIMIT_HMAC_SECRET` | Exact match with Render |

> Do **not** set `DATABASE_URL` or `JWT_ACCESS_SECRET` in Vercel. Do **not** set any `NEXT_PUBLIC_*` variable for backend URLs or secrets.

---

## 3. Build, Start, Migration & Seed Commands

### Render (`apps/api`, Service Root = Repository Root)
- **Build Command:**
  ```bash
  corepack enable && corepack prepare pnpm@10.6.5 --activate && pnpm install --frozen-lockfile && pnpm prisma:generate && pnpm --filter api build
  ```
- **Start Command:**
  ```bash
  pnpm --filter api start:prod
  ```
- **Health Check Path:** `/health`

> Neither the build command nor the start command runs `prisma migrate deploy` or `prisma:seed`.

### Vercel (`apps/web`, Root Directory = `apps/web`)
- **Framework Preset:** Next.js (auto-detected)
- **Node.js Version:** `22.x`
- **Build Output:** Standard Next.js SSR + Route Handlers (never static export).

### Explicit Database Migration Procedure (One-Time / Pre-Release)
Never run `prisma migrate reset`, `prisma migrate dev`, or `prisma db push` against the hosted database.

1. **Option A — Secured Manual GitHub Actions Workflow ([`.github/workflows/migrate-production.yml`](../.github/workflows/migrate-production.yml)):**
   - Configure GitHub Environment `production` with secret `PRODUCTION_DATABASE_URL`.
   - Trigger **Migrate Production Database** manually (`workflow_dispatch`) on `main` and supply the exact `expected_database_name`.
   - The workflow verifies the target host/database name, runs `prisma validate`, checks `prisma migrate status`, runs `prisma migrate deploy`, re-verifies `prisma migrate status`, and confirms `trg_job_events_append_only` (`tgenabled = 'O'`) and `uq_job_events_job_sequence`.
2. **Option B — Trusted Local CLI (without touching `.env`):**
   ```bash
   # PowerShell (set DATABASE_URL only in current process, verify identity first)
   $env:DATABASE_URL="<hosted-session-compatible-tls-url>"
   pnpm --filter api exec prisma validate
   pnpm --filter api exec prisma migrate status
   pnpm --filter api exec prisma migrate deploy
   pnpm --filter api exec prisma migrate status
   ```

### Explicit Demo Data Seeding
Only run after migrations succeed and database identity is confirmed. Never embed real or demo passwords in source code or workflow files.

```bash
# Required explicit production safeguards:
export NODE_ENV=production
export ALLOW_PRODUCTION_SEED=true
export SEED_TARGET_DATABASE="<exact_hosted_database_name>"
export APP_TIMEZONE=Asia/Kolkata
export DATABASE_URL="<hosted-session-compatible-tls-url>"

# Credentials supplied securely in current shell session only:
export SEED_DISPATCHER_NAME="Meera Deshmukh"
export SEED_DISPATCHER_EMAIL="dispatcher@dispatch-demo.example"
export SEED_DISPATCHER_PASSWORD="<generated-dispatcher-password>"
export SEED_TECHNICIAN_NAME="Arjun Nair"
export SEED_TECHNICIAN_EMAIL="arjun.nair@dispatch-demo.example"
export SEED_TECHNICIAN_PASSWORD="<generated-tech1-password>"
export SEED_ADDITIONAL_TECHNICIANS='[{"name":"Priya Sharma","email":"priya.sharma@dispatch-demo.example","password":"<generated-tech2-password>"},{"name":"Rohan Das","email":"rohan.das@dispatch-demo.example","password":"<generated-tech3-password>"},{"name":"Ananya Iyer","email":"ananya.iyer@dispatch-demo.example","password":"<generated-tech4-password>"},{"name":"Vikram Patel","email":"vikram.patel@dispatch-demo.example","password":"<generated-tech5-password>"}]'

pnpm --filter api exec ts-node prisma/seed.ts
```

Note: `seed.ts` refuses to run in `NODE_ENV=production` unless `ALLOW_PRODUCTION_SEED=true`, `SEED_TARGET_DATABASE` matches both `DATABASE_URL` and live `SELECT current_database()`, and the target is neither a `_test` DB nor a loopback host. Re-running is idempotent and preserves existing user records and job edits.

---

## 4. Health Check, Redeployment & Safe Recovery

### Health Check Verification
```bash
curl -i https://<api-host>/health
```
- Expect HTTP `200` with `{"status":"ok","database":"connected","timestamp":"..."}` when PostgreSQL responds to `SELECT 1`.
- Expect HTTP `503` with `{"status":"error","database":"disconnected","timestamp":"..."}` when PostgreSQL is unreachable.

### Redeployment Procedure
1. Push verified changes to `main` and confirm `.github/workflows/ci.yml` passes.
2. If new migrations were added, run `.github/workflows/migrate-production.yml` (`workflow_dispatch`) before promoting traffic.
3. Update any changed environment variables on Render, Vercel, and/or GitHub Environment `production` (`APP_ORIGIN`, `BACKEND_API_URL`, shared HMAC secrets, and `DATABASE_URL` / `PRODUCTION_DATABASE_URL` upon database password rotation), then trigger a redeploy in Render/Vercel so runtime instances pick up the updated environment.
4. Re-verify `GET /health`, login flow, cookie attributes (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`), and core read checks.

### Safe Rollback & Troubleshooting
- **Application Rollback:** Use Vercel's *Promote to Production* on the previous known-good deployment and Render's *Rollback* to the prior deploy. Because migrations in this project are additive, older builds should only be restored alongside compatible schema versions; never run `prisma migrate reset` to downgrade.
- **Cold-Start Delays (~50s):** Render's Free tier spins down after 15 minutes of inactivity. The first request (or BFF SSR call) after idle time may pause up to ~60 seconds or trigger a transient `502` from the BFF if upstream timeout occurs while Render + Neon wake up. Wait 10–15 seconds and retry `GET /health` before diagnosing a failure.
- **403 on Login or Mutations:** Verify `APP_ORIGIN` on **both** Vercel and Render matches the exact HTTPS browser origin (`https://<domain>` with no trailing slash).
- **429 Login Rate Limit During Smoke Tests:** `LoginRateLimitService` enforces 5 attempts/60s per IP and per account in `login_rate_limits`. Wait 60 seconds for window expiration rather than weakening rate-limit bounds.
- **Database Connection Refused / Paused:** Check Neon compute status or resume a paused Supabase free project in the provider dashboard. Verify `DATABASE_URL` uses SSL (`sslmode=require`) and a session-compatible endpoint.
