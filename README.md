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
    (app)/              signed-in shell: Command Center, /design showcase
    api/                auth, health, cron
  components/
    ui/                 design system: Button, Card, Badge, StatusPill, Avatar,
                        TaskChip, ChecklistItem, ProgressBar, StatCard, …
    layout/             sidebar, mobile nav, user menu
  server/
    domain/             business logic (task codes, state machine, queries…)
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
