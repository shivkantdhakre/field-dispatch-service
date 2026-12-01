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
| 2 | Jobs (create, edit, archive, restore, queue) | Partial | Dispatchers create, view, edit (including descriptive corrections on `COMPLETED` jobs with `FOR UPDATE` + `expectedUpdatedAt` concurrency safety and schedule-change overlap checks), archive, restore, manage technician assignments, and view timeline/parts/notes; search/filter/sort arrive in Session 5. |
| 3 | Parts used | Complete | `POST/GET /jobs/:jobId/parts`, decimal-safe `DECIMAL(10,2)` (`0.01..99999999.99`) parsing via `Prisma.Decimal`, atomic `PartUsage` + `PART_RECORDED` event logging (`JobEventService`), completion gate (`>= 1` part), BFF `/api/jobs/[id]/parts`, paginated UI parts panel (`Load older parts` >100 items), concurrency tests, and Playwright Chromium verification implemented. |
| 4 | Job lifecycle with rules | Complete | Forward-only state machine (`UNASSIGNED <-> ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED`), `PATCH /jobs/:id/status` with mandatory `expectedUpdatedAt` (`409` conflict/refresh), job-then-technician completion locking releasing overlapping availability, completion note + parts gate, UI stepper/controls, and concurrency/browser tests implemented. |
| 5 | Assignment & scheduling overlap prevention | Complete | Implemented `POST/PATCH/DELETE /jobs/:jobId/assignments`, `GET /technicians`, `GET /jobs/my`, 10-step sorted-UUID `FOR UPDATE` locking across assignments/schedule edits/restores, half-open `[start, end)` UTC overlap checks, atomic reassignment, structured `409` conflict UI, `/my-jobs` view, multi-instance concurrency tests, and Playwright Chromium browser verification. |
| 6 | Finding jobs (search, filters, sorting, pagination) | Partial | Server-side pagination, archive toggle, and technician `/my-jobs` scoping implemented; search, filters, and sort controls scheduled for Session 5. |
| 7 | Bulk assignment & daily CSV dispatch sheet export | Not done | Scheduled for Session 5. |
| 8 | Dashboard KPIs, breakdowns & 14-day chart | Not done | Role-aware `/dashboard` landing shell implemented; live metrics and charts scheduled for Session 5. |
| 9 | Immutable job history timeline | Complete | `job_events` table, `trg_job_events_append_only` DB trigger, deterministic per-job `event_sequence` (`JobEventService` + `uq_job_events_job_sequence`), `POST /jobs/:jobId/notes` (`NOTE_ADDED`), `GET /jobs/:jobId/events` (`eventSequence DESC` paginated), strict event-type metadata allowlist sanitization, BFF routes, paginated notes (`Load older notes`) & human-readable timeline UI, and tests implemented. |
| 10 | Running-late alerts & versioned dismissal | Not done | `late_alert_dismissals` table, unique `(job_id, schedule_version)` constraint, and `scheduleVersion` increments implemented; alert detection, badge, and dismissal UI scheduled for Session 5. |

## How much time did you actually spend?

## What would you do next, with another 12 hours?

## What are you least happy with in this codebase, and why?
