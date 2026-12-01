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
| 1 | Accounts and roles (`DISPATCHER` / `TECHNICIAN`) | Partial | Email/password login (`Argon2id`), HTTP-only BFF cookie auth, JWT + live DB active/role validation, PostgreSQL-backed login throttling, server-side RBAC, dispatcher technician roster (`GET /technicians`), and technician-scoped `/my-jobs` + `GET /jobs/:id` isolation implemented; technician status/parts mutations arrive in Session 4. |
| 2 | Jobs (create, edit, archive, restore, queue) | Partial | Dispatchers create, view, edit (including descriptive corrections on `COMPLETED` jobs with `FOR UPDATE` + `expectedUpdatedAt` concurrency safety and schedule-change overlap checks), archive, restore, and manage technician assignments (`Assign` modal / `/jobs/[id]`) with atomic `JobEvent` logging and server pagination; search/filter/sort and timeline arrive in Sessions 4–5. |
| 3 | Parts used | Not done | Schema `part_usages` table and constraints implemented in PostgreSQL; API/UI endpoints scheduled for Session 4. |
| 4 | Job lifecycle with rules | Partial | `UNASSIGNED <-> ASSIGNED` status consistency on first assignment and last-technician removal (`EN_ROUTE`/`ON_SITE` removal blocked per Decision 14) implemented; `EN_ROUTE`/`ON_SITE`/`COMPLETED` transitions and completion gate remain scheduled for Session 4. |
| 5 | Assignment & scheduling overlap prevention | Complete | Implemented `POST/PATCH/DELETE /jobs/:jobId/assignments`, `GET /technicians`, `GET /jobs/my`, 10-step sorted-UUID `FOR UPDATE` locking across assignments/schedule edits/restores, half-open `[start, end)` UTC overlap checks, atomic reassignment, structured `409` conflict UI, `/my-jobs` view, multi-instance concurrency tests, and Playwright Chromium browser verification. |
| 6 | Finding jobs (search, filters, sorting, pagination) | Partial | Server-side pagination, archive toggle, and technician `/my-jobs` scoping implemented; search, filters, and sort controls scheduled for Session 5. |
| 7 | Bulk assignment & daily CSV dispatch sheet export | Not done | Scheduled for Session 5. |
| 8 | Dashboard KPIs, breakdowns & 14-day chart | Not done | Role-aware `/dashboard` landing shell implemented; live metrics and charts scheduled for Session 5. |
| 9 | Immutable job history timeline | Partial | `job_events` table, `trg_job_events_append_only` DB trigger, deterministic per-job `event_sequence` (`JobEventService` + `uq_job_events_job_sequence`), and transactional creation/edit/archive/restore/assignment/unassignment events implemented; status/part/note events and UI timeline viewer arrive in Session 4. |
| 10 | Running-late alerts & versioned dismissal | Not done | `late_alert_dismissals` table, unique `(job_id, schedule_version)` constraint, and `scheduleVersion` increments implemented; alert detection, badge, and dismissal UI scheduled for Session 5. |

## How much time did you actually spend?

## What would you do next, with another 12 hours?

## What are you least happy with in this codebase, and why?
