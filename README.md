# Monk OS

The internal operating system for **Monk Media One**: tasks, SOP checklists, client instructions, deliverable calendars, approvals and reporting, with a process the system enforces.

See [`PLAN.md`](./PLAN.md) for the full product plan and build phases.

|           |                                                                            |
| --------- | -------------------------------------------------------------------------- |
| Framework | Next.js 16 (App Router) + TypeScript strict                                |
| Database  | PostgreSQL (Neon now, Docker/VPS later) via Prisma 7 + `pg` driver adapter |
| Auth      | Auth.js v5, email + password, roles in the DB                              |
| UI        | Tailwind v4, shadcn-style components, Framer Motion, Lucide                |
| Time zone | Asia/Kolkata for display and date logic; timestamps stored in UTC          |

---

## Local setup

Requirements: **Node ≥ 22.18** (the seed and tests use Node's built-in TypeScript support), **pnpm 10**, and a Postgres 16+ database.

```bash
pnpm install
```

```bash
cp .env.example .env
```

Edit `.env`: set `DATABASE_URL`/`DIRECT_URL` (a local Postgres URL works for both) and a long random `AUTH_SECRET` (`openssl rand -base64 32`).

```bash
pnpm db:migrate
```

```bash
pnpm db:seed
```

```bash
pnpm dev
```

Open http://localhost:3000 and sign in. Every seeded account uses the password `monk123` (dev only):

| Email                                                                     | Role                      |
| ------------------------------------------------------------------------- | ------------------------- |
| `admin@monkmediaone.test`                                                 | Admin                     |
| `riya@monkmediaone.test`                                                  | PM · Execution            |
| `karan@monkmediaone.test`                                                 | PM · Client Communication |
| `pranjal@`, `bhavik@`, `ayush@`, `sarvesh@`, `bhargavi@monkmediaone.test` | Team Member               |

No local Postgres? `docker compose up -d db` starts one on the compose network. To reach it from the host, add `ports: ["5432:5432"]` to the `db` service.

### Scripts

| Script                         | What it does                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `pnpm dev` / `build` / `start` | Next.js dev server / production build / production server                              |
| `pnpm typecheck`               | Generates route types, then `tsc --noEmit`                                             |
| `pnpm lint` / `format`         | ESLint / Prettier                                                                      |
| `pnpm test`                    | Unit tests for core rules (state machine, task codes, permissions) using `node --test` |
| `pnpm db:migrate`              | Create/apply a migration in development (`prisma migrate dev`)                         |
| `pnpm db:deploy`               | Apply migrations in production (`prisma migrate deploy`)                               |
| `pnpm db:seed`                 | **Wipes** the database and loads demo data                                             |
| `pnpm db:generate`             | Regenerate the Prisma client (also runs on install)                                    |

---

## Neon setup

1. Create a Neon project (we use region `aws-ap-southeast-1`, Singapore, closest to Ahmedabad).
2. Copy two connection strings from the Neon console → _Connect_:
   - **Pooled** (host contains `-pooler`) → `DATABASE_URL`, used by the app at runtime.
   - **Direct** (no `-pooler`) → `DIRECT_URL`, used by `prisma migrate`.
3. Apply migrations against Neon:

```bash
pnpm db:deploy
```

Optional demo data on a fresh Neon database (this wipes it). Always set `SEED_PASSWORD` on any database reachable from the internet. The repo is public, so `monk123` is public too:

```bash
NODE_ENV=production SEED_ALLOW_PRODUCTION=1 SEED_PASSWORD='<a strong password>' pnpm db:seed
```

App code uses only standard Postgres features, so Neon can be swapped for any Postgres.

---

## Vercel deploy

1. Import the GitHub repo into Vercel (framework: Next.js; the build command comes from `package.json`).
2. Set environment variables for **Production** and **Preview**:
   `DATABASE_URL` (Neon pooled), `DIRECT_URL` (Neon direct), `AUTH_SECRET`, `CRON_SECRET`, `APP_TIMEZONE=Asia/Kolkata`,
   and optionally `STORAGE_DRIVER=vercel-blob` + `BLOB_READ_WRITE_TOKEN`.
3. Migrations are **not** run during the Vercel build. Run `pnpm db:deploy` (with `DIRECT_URL` pointing at Neon) whenever a PR adds a migration, before or right after merging.
4. Cron: `vercel.json` schedules `/api/cron/dispatch-events` daily. Vercel sends `Authorization: Bearer $CRON_SECRET` automatically.

---

## Moving to a VPS (Docker)

Everything Vercel- or Neon-specific sits behind adapters, so the move is a config change:

| Concern        | On Vercel today              | On the VPS                                                                                                                              |
| -------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Database       | Neon (pooled + direct URLs)  | `db` service in `docker-compose.yml` (or any Postgres)                                                                                  |
| Files          | `STORAGE_DRIVER=vercel-blob` | `STORAGE_DRIVER=local` + the `uploads` volume                                                                                           |
| Cron           | `vercel.json`                | host crontab calling the same URLs, e.g. `curl -H "Authorization: Bearer $CRON_SECRET" https://os.example.com/api/cron/dispatch-events` |
| Email/WhatsApp | `EMAIL_DRIVER=webhook` → n8n | same                                                                                                                                    |

Steps:

```bash
cp .env.example .env
```

Set `AUTH_SECRET`, `CRON_SECRET` and `POSTGRES_PASSWORD` in `.env`, then:

```bash
docker compose up -d --build
```

The app container runs `prisma migrate deploy` on start and serves on port 3000. Put Caddy or Nginx in front for HTTPS. To move existing data, `pg_dump` from Neon and `pg_restore` into the compose database before first start.

---

## Project structure

```
src/
  app/                  routes & pages (UI only)
    (auth)/login        sign-in
    (app)/              signed-in shell: Command Center, tasks, clients,
                        settings, account, /design showcase
    api/                auth, health, cron
  components/
    ui/                 design system: Button, Card, Badge, StatusPill, Avatar,
                        TaskChip, ChecklistItem, ProgressBar, StatCard, …
    layout/             sidebar, mobile nav, user menu
    tasks/              person cards, Kanban, list, task detail, bulk table
    filters/            URL-synced filter controls
  server/
    domain/             business logic: task (service, queries, state machine,
                        codes, paste parsing, warnings), client, user, sop
    action.ts           runAction(): the thin Server Action wrapper
    auth/               Auth.js config, session helpers, permissions policy
    adapters/           storage · email · cron · queue (swappable)
    events/             domain event types, outbox writer, dispatcher
    db.ts               Prisma client (pg adapter)
  lib/                  env, dates (Asia/Kolkata), zod schemas, utils
  generated/prisma      generated Prisma client (git-ignored)
prisma/                 schema, migrations, seed
tests/                  node:test unit tests for core rules
```

Rules for contributors (and Claude Code): business logic goes only in `src/server/domain`, permission checks only through `can()` in `src/server/auth/permissions.ts`, and pages use only design-system components. See `src/server/domain/README.md`.

## What's built (Phase 1: core workflow)

- **Clients**: list with this month's counts and deliverables %, create/edit (the 3-letter code is fixed once created), archive (soft, blocked while tasks are open), detail page with quick links, Client Instructions panel, tasks and a notes/activity log.
- **Tasks**: one card per person (Today by default, overdue included), Tomorrow / Day after / Week / Month / Custom / All / Ad-hoc tabs, By person · By status · List views, combinable filters in the URL, side panel (`?task=CODE`) and full page (`/tasks/CODE`).
- **New tasks**: bulk table per client with paste from Google Sheets/Excel, duplicate/delete rows, row-level validation, and soft warnings (weekend/holiday, publish before due, duplicates, workload) that need a "Create anyway". Separate ad-hoc form (`AH` codes, requested by, channel, billable, reason).
- **Task detail**: next-step bar driven by the state machine (blocked actions say why), SOP + client-instruction checklist snapshotted when work starts and gating submission, caption/hashtags, links, comments with @mentions, activity log, edit/assign/collaborators/cancel for PMs.
- **Command Center**: clickable count cards with This week / This month / All time, team workload strip, today across the team, upcoming publishes.
- **Settings** (Admin): people, roles, colours, daily limits, password resets; task type names and flags. **Account**: change your own password.

Every write goes through `src/server/domain/*` (Zod-validated, permission-checked, logged to `ActivityLog`, outbox event in the same transaction).

## What's built (Phase 2: process control)

- **SOPs & Client Instructions** (`/sops`): filters by kind, client, type, platform and active; create/edit with drag-to-reorder items, required vs optional, assignee vs reviewer items, help links, activate/deactivate. **Every save is a new version** with who/when/change note and a readable diff in the history panel. **Preview checklist** for any client + type + platform.
- **Checklist on tasks**: snapshotted from the matching SOPs + client instructions when work starts. Required items must be ticked; optional items ticked or **skipped with a reason**. When an SOP changes, open tasks show **“SOP updated — N new items” + Pull latest** (changed items need re-ticking).
- **Internal review**: a **reviewer checklist** must be ticked before “Approve & send to client”. **Request revision requires picking the failed items** (or “not on the checklist”) plus a note; failed assignee items are unticked and highlighted, and every failure is recorded (`ChecklistFailure`) for the most-failed report.
- **Client hand-off**: internal approval lands in the Client Comms PM’s **Send to client** queue → **Mark sent to client** (timestamped) → **Waiting on client** (days waiting) → client approved / client wants changes.
- **Client Instructions panel** on the client page (add/edit) and inside every task, even before work starts.
- **PM Desk** (`/desk`): Execution (internal review queue, most-failed items, workload by person, unassigned, spillover queue) and Client Comms (send to client, waiting on client, ready to schedule, today’s publishes, clients with no update in 7+ days, client-caused spillovers), scoped to “my clients” by default.

Schema change: `Task.sentToClientAt` and the `ChecklistFailure` table (migration `20261221095911_phase2_review_handoff`). Apply with `pnpm db:deploy` on any environment.

## What's built (Phase 3: deliverables & spillover)

- **Deliverable plans** (client → Deliverables tab): lines per platform + type with quantity and posting rhythm (weekdays). Copy the package default or last month into a new month; mark a month as the package default.
- **Generate tasks from plan**: draft rows for everything planned but not yet created, spread by rhythm (skipping holidays, due 2 working days before publish, usual assignee pre-filled). The PM reviews them in the bulk table before creating. The bulk table also does **Copy last month** and **templates** (save / apply).
- **Deliverables tracker**: per client (planned, in progress, in review, approved, published, spilled, on-track/behind/at-risk) and **all clients on one screen** (`/deliverables`), most behind first. The Command Center lists clients that are behind.
- **Calendars**: client calendar (default client tab) and master **Brand calendar** (`/calendar`) with filters by client, PM, assignee, platform and status. Status-coloured chips with code, platform, type and assignee; legend with counts; **drag to reschedule** within the month; dropping into another month asks for a spillover reason. Agenda list on phones.
- **Client share link**: read-only calendar at `/share/{token}` (no login; no assignees or internal codes); PMs can reset the link.
- **Spillover**: bulk action (task lists, PM Desk spillover queue, calendar drag, task detail) moving tasks to a date or by N days with a required reason (note required for "Other"). Keeps `originalDueDate`, bumps `spilloverCount`, records `spilledFromMonth`; client setting decides whether it counts against the original or the new month. "↪ spilled" badges show reason and original date. Tasks can also be **split**.
- **Daily job** `GET /api/cron/daily` (Bearer `CRON_SECRET`): overdue flags, flags unfinished tasks of a finished month as spilled, dispatches events. `vercel.json` runs it at 06:00 IST.

## What's built (Phase 4: insight)

- **Client health** (`/health`, client → Health tab): 0–100 score from on-time delivery, deliverables vs plan, overdue tasks, client revision rate, client approval turnaround, spillovers (client- vs agency-caused) and the PM's monthly 1–5 rating. Factors with no data are left out and weights re-normalised. Green/amber/red bands, manual flags (payment pending, unhappy, renewal due), 6-month trend. Weights and bands are editable in Settings. Scores refresh **after every task change** (outbox handler run with `after()`) and in the daily job; badges show on the clients list and the Command Center lists clients needing attention.
- **Monthly reports** (`/reports`, client → Reports tab): automatic section (planned vs delivered, published list with links, on-time %, revisions, spillovers with reasons, ad-hoc work with billable highlighted) + manual performance numbers and notes. Saving freezes a **version** (history list). **Download PDF** uses the browser's print-to-PDF with a print stylesheet (A4, light, Monk Media One branding); no PDF library or server rendering needed.
- **Team** (`/team`): per person open/overdue load, completed this month, on-time %, **SOP first-pass rate** (approved internally without an internal revision), failed checklist items and spillovers by cause.
- **⌘K command palette** (tasks by code or title, clients, people, pages, quick create) and shortcuts: `N` new tasks, `/` search, `G` then `H/T/C/K/L/D/S/M/R/E` to jump, `?` for the list.

## What's built (Phase 5: automation & agent readiness)

- **Outbox dispatcher** delivers every domain event to in-app handlers (health, notifications) and **outbound webhooks** (Settings → Webhooks): HMAC-signed, per-webhook delivery log, retried until success without re-sending to webhooks that already got it. Runs right after each change (`after()`) and in the daily job.
- **Notifications**: bell with unread count; nudges for assignment, @mentions, review waiting, client hand-off, changes requested and spillovers. Each person picks WhatsApp/email channels, kinds and the **6:00 IST morning digest** under Account → Notifications; those go to n8n as `notification.created` / `notification.digest`.
- **`/api/v1` + API keys** (Settings → API keys & agents): agents are a real actor type with scopes (permission actions or `area.*`), the same state machine and checklist gates, and attributed activity. `GET /api/v1` is a machine-readable index with JSON Schemas from the Zod contracts (ready as agent tool definitions). `GET /api/v1/events` lets agents poll the outbox.
- See [`docs/n8n.md`](./docs/n8n.md) for wiring n8n (signature check, WhatsApp/email flow, API examples).
- Not built: **Postiz** integration (optional in the plan; needs a Postiz instance and approval to add that service).

Env: `APP_URL` (absolute links in messages). Schema change: migration `20261221160022_phase5_automation`.
