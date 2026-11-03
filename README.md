# Startup Operations Tracker

A secure internal workspace for daily planning, task ownership, execution tracking,
approval workflows and end-of-day reporting. Built from **PRD v1.0** (`../DOC-20261023-WA0006.pdf`).

> **Core principle (PRD §1):** a member *submitting* work is never the same as a reviewer
> *approving* it. They are separate states, separate events, and are reported separately.

## What's in the box

| Area | Where |
|---|---|
| Database schema, RLS, immutable history | `supabase/migrations/20261023000100_core_schema.sql` |
| Trusted operations (state machine, approvals, reports, membership) | `supabase/migrations/20261023000200_rpc.sql` |
| Private attachments bucket + realtime | `supabase/migrations/20261023000300_storage_realtime.sql` |
| API contract (PRD §12) | `app/api/**/route.ts` |
| Screens (PRD §8) | `app/(app)/**/page.tsx`, `app/login`, `app/onboarding` |
| Security wrapper (CSRF, auth, validation, rate-limit, errors) | `lib/api/handler.ts` |
| CSP nonce + session refresh | `proxy.ts`, `next.config.ts` |
| Notification outbox worker + reminders | `lib/notifications/worker.ts`, `app/api/cron/notifications` |
| Tests | `tests/unit`, `tests/db` (real Postgres via PGlite), `tests/e2e` (Playwright) |
| Leads: Harvey mirror, approval queue, laptop sync script | `supabase/migrations/20261103000100_harvey_leads.sql`, `app/(app)/leads`, `scripts/harvey-sync.mjs` |
| Meetings: every Calendly booking, fetched automatically | `supabase/migrations/20261104000100_calendly_meetings.sql`, `app/(app)/meetings`, `lib/meetings` |
| Docs | `docs/SECURITY.md`, `docs/OPERATIONS.md`, `docs/TRACEABILITY.md`, `docs/HARVEY_SYNC.md`, `docs/MEETINGS.md` |

## Architecture (PRD §10)

```
Browser (Next.js UI) ──fetch JSON──▶ Route handlers (lib/api/handler.ts: CSRF · auth · Zod · rate-limit)
        │                                   │ user's JWT (anon key) — never the service role
        │ realtime signal → router.refresh  ▼
        └──────────────── Supabase ── PostgREST ──▶ SECURITY DEFINER RPCs  ──▶ tables (RLS, append-only history)
                                                     (authz + state machine + event + notification in ONE transaction)
Cron ──Bearer CRON_SECRET──▶ /api/cron/notifications ──service role──▶ outbox claim/complete + reminders
```

* Clients have **SELECT-only** grants, filtered by RLS. Every write goes through a database
  function that re-derives the actor, organization and role server-side.
* Status, approver, and timestamps are written only by those functions (`now()` on the server).
* Realtime is a refresh *signal*; the UI always re-reads authoritative data.

## Getting started (local)

Prereqs: Node 20.9+, Docker (for the local Supabase stack).

```bash
cd startup-ops
npm ci
cp .env.example .env.local           # fill in values printed by `supabase start`
npm run db:start                     # local Postgres/Auth/Storage/Realtime, applies migrations
npm run bootstrap -- "Acme" "Asia/Kolkata" founder@acme.com
npm run dev                          # http://localhost:3000
```

Sign-ups are disabled; people get in only via **Team → Invite** (or the bootstrap script).

## Verify

```bash
npm run typecheck    # strict TS (app + tests)
npm test             # unit + database/RLS/state-machine tests on real Postgres (no Docker needed)
npm run build        # production build
npm run test:e2e     # Playwright (needs db:start + dev server + .env.local)
```

## Roles

| Role | Can |
|---|---|
| **admin** (founder) | everything: plan/assign/reassign/edit/cancel/carry-forward, review, close/reopen days, manage team & settings |
| **reviewer** (team lead) | see all org tasks, approve / request changes / reopen, view reports — **never their own work** |
| **member** | see only tasks assigned to them; start, add notes/links/files, submit, respond to feedback |

## Deliberate MVP decisions (PRD §21 "open decisions")

| Decision | Choice |
|---|---|
| Single vs multi-org | Organization scoping on every row from day one; users may belong to several orgs. |
| Member acknowledgement | Optional — assignment is recorded immediately; "Start work" is the acknowledgement. |
| Which tasks need approval | All tasks require approval. |
| Day closure | Snapshots are immutable; reopening needs admin + reason, is audited, and re-closing creates a new version (old one kept). |
| External notifications | In-app first. Email via a signed webhook outbox is built but off until configured and opted-in per user. |
| Report scope | Tasks whose planned date = the reporting date (org timezone). Cancelled tasks are excluded from rate denominators. |
| Retention | **Not decided — must be set before production** (see `docs/OPERATIONS.md`). |

Not in this MVP (PRD §4.2/4.3): push notifications, recurring templates, PDF export, AI, native apps, payroll/surveillance features.
