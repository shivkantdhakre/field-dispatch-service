# Submission

Fill this in and commit it. This is the first file we open.

## Links

- **GitHub repository:** <public repo URL>
- **Live application:** <deployed URL>

## Notes for the reviewer

<Anything we should know before opening the link — e.g. your host sleeps when idle and the first
request can take up to a minute.>

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| <role 1> | | |
| <role 2> | | |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | Next.js 15 (App Router), TypeScript, Tailwind CSS v4 | Fast App Router SSR, type-safe UI, and same-origin BFF route handlers for secure HTTP-only cookie auth |
| Backend | NestJS 11, TypeScript, Prisma 6, Argon2id, Passport JWT | Modular monolith with DTO validation, fail-closed guards, and transactional ACID guarantees |
| Database | PostgreSQL 17 | Row-level `FOR UPDATE` locking, partial unique indexes, CHECK constraints, and append-only triggers |
| Hosting | Vercel (Frontend), Render (Backend), Managed PostgreSQL (target) | Free-tier friendly separation matching frontend SSR/BFF, REST API, and relational database |

## Goal checklist

Mark each honestly. Partial is fine — say what is partial.

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles (`DISPATCHER` / `TECHNICIAN`) | Complete | Email/password login (`Argon2id`), HTTP-only BFF cookie auth, JWT + live DB active/role validation, PostgreSQL-backed login throttling, server-side RBAC, dispatcher technician roster (`GET /technicians`), technician-scoped `/my-jobs` + `GET /jobs/:id` isolation, and technician-only lifecycle/parts mutations + active-assignment `404` concealment implemented. |
| 2 | Jobs (create, edit, archive, restore, queue) | Complete | Dispatchers create, view, edit (including descriptive corrections on `COMPLETED` jobs with `FOR UPDATE` + `expectedUpdatedAt` concurrency safety and schedule-change overlap checks), archive, restore, manage technician assignments, bulk assign, export daily dispatch sheets, and view timeline/parts/notes. |
| 3 | Parts used | Complete | `POST/GET /jobs/:jobId/parts`, decimal-safe `DECIMAL(10,2)` (`0.01..99999999.99`) parsing via `Prisma.Decimal`, atomic `PartUsage` + `PART_RECORDED` event logging (`JobEventService`), completion gate (`>= 1` part), BFF `/api/jobs/[id]/parts`, paginated UI parts panel (`Load older parts` >100 items), concurrency tests, and Playwright Chromium verification implemented. |
| 4 | Job lifecycle with rules | Complete | Forward-only state machine (`UNASSIGNED <-> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), `PATCH /jobs/:id/status` with mandatory `expectedUpdatedAt` (`409` conflict/refresh), job-then-technician completion locking releasing overlapping availability, completion note + parts gate, UI stepper/controls, and concurrency/browser tests implemented. |
| 5 | Assignment & scheduling overlap prevention | Complete | Implemented `POST/PATCH/DELETE /jobs/:jobId/assignments`, `POST /jobs/bulk-assign`, `GET /technicians`, `GET /jobs/my`, 10-step sorted-UUID `FOR UPDATE` locking across assignments/bulk-assign/schedule edits/restores, half-open `[start, end)` UTC overlap checks, atomic reassignment, structured `409` conflict UI, `/my-jobs` view, multi-instance concurrency tests, and Playwright Chromium browser verification. |
| 6 | Finding jobs (search, filters, sorting, pagination) | Complete | Server-side case-insensitive search (customer, site, description, exact UUID), status/priority/active-technician/`APP_TIMEZONE` date-range filters, allowlisted deterministic sorting (`scheduledStartAt`, `customerName`, `createdAt`, `updatedAt`), archive toggle, bounded pagination, debounced search UI (`JobsListClient`) with stale-response cancellation, and backend/browser tests implemented. |
| 7 | Bulk assignment & daily CSV dispatch sheet export | Complete | Dispatcher-only `POST /jobs/bulk-assign` (1–50 unique UUIDs, sequential per-job transactions via `AssignmentsService.assign()`, partial-success per-job outcomes, `/bulk-dispatch` & `/jobs` selection up to 50 across pages + confirmation dialog) and `GET /reports/daily-dispatch.csv` (RFC 4180 UTF-8, `APP_TIMEZONE` local-day bounds, formula-injection protection, raw-byte `no-store` BFF route, UI date picker + download control) implemented. |
| 8 | Dashboard KPIs, breakdowns & 14-day chart | Complete | Dispatcher-only `GET /dashboard/summary` (PostgreSQL KPIs, 5-status non-archived breakdown, active technician workload including zero-load technicians without email leakage, and 14-day `completedAt` chart in `APP_TIMEZONE`), private technician `/dashboard` workspace (`/api/my-jobs`), and backend/Playwright verification implemented. |
| 9 | Immutable job history timeline | Complete | `job_events` table, `trg_job_events_append_only` DB trigger, deterministic per-job `event_sequence` (`JobEventService` + `uq_job_events_job_sequence`), `POST /jobs/:jobId/notes` (`NOTE_ADDED`), `GET /jobs/:jobId/events` (`eventSequence DESC` paginated), strict event-type metadata allowlist sanitization, BFF routes, paginated notes (`Load older notes`) & human-readable timeline UI, and tests implemented. |
| 10 | Running-late alerts & versioned dismissal | Complete | Derived `scheduledStartAt + estimatedDurationMinutes` check against PostgreSQL `clock_timestamp()` (`GET /late-alerts`, `POST /late-alerts/:jobId/dismiss`), `LateAlertDismissal` `(job_id, schedule_version)` idempotent concurrency-safe dismissal (`ON CONFLICT DO NOTHING`, `409` stale version refresh, reappearing on schedule change), `/alerts` page, live `AppShell` navigation badge, and tests implemented. |

## How much time did you actually spend?

## What would you do next, with another 12 hours?

## What are you least happy with in this codebase, and why?
