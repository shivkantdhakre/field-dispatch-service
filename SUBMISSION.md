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
| 1 | | Done / Partial / Not done | |
| 2 | | | |
| 3 | | | |
| 4 | | | |
| 5 | | | |
| 6 | | | |
| 7 | | | |
| 8 | | | |
| 9 | | | |
| 10 | | | |

## How much time did you actually spend?

## What would you do next, with another 12 hours?

## What are you least happy with in this codebase, and why?
