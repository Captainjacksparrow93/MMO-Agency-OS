# Monk OS — Claude Code Build Plan (v2)

> **How to use this file:** Save it in the project root as `PLAN.md` and tell Claude Code:
> _"Read PLAN.md fully. Start with Phase 0. At every ✅ CHECKPOINT, stop, show me what you built and how to test it, and wait for my go-ahead."_

---

## 0. What we're building

**Monk OS** is the internal operating system for **Monk Media One**, a digital marketing / social media agency in Ahmedabad (team of ~7). It is where the whole team plans, does, checks and delivers client work: tasks, SOP checklists, client instructions, brand deliverable calendars, approvals and reporting.

**Design goal:** _Everyone follows the process, and the system makes mistakes hard to make._ The app guides each person to the next correct step and blocks shortcuts (for example, a task can't be submitted until every SOP checklist item is ticked).

**Future goal:** Monk OS will become **agentic**. AI agents will create tasks, check work against SOPs, write captions, chase approvals and produce reports. Build it so agents can be plugged in later **without rewriting the core** (see §11).

---

## 1. Tech stack & deployment

| Layer       | Choice                                                  | Notes                                                     |
| ----------- | ------------------------------------------------------- | --------------------------------------------------------- |
| Framework   | **Next.js (App Router) + TypeScript (strict)**          | Server Actions + route handlers                           |
| DB          | **PostgreSQL on Neon**                                  | Use pooled URL for the app, direct URL for migrations     |
| ORM         | **Prisma**                                              | `DATABASE_URL` (pooled) + `DIRECT_URL` (direct)           |
| Validation  | **Zod**                                                 | One schema per input, shared by UI, API and future agents |
| Auth        | **Auth.js** (email + password, Google optional)         | Roles stored in DB                                        |
| UI          | **Tailwind + shadcn/ui + Framer Motion + Lucide icons** | See §10 for the look                                      |
| Calendar    | FullCalendar (or similar)                               | Month / week / list                                       |
| Files       | Storage adapter interface → **Vercel Blob** for now     | Must be swappable to S3 / VPS storage                     |
| Jobs / cron | **Vercel Cron** → route handlers                        | Health score, spillover detection, daily digest           |
| Hosting     | **Vercel** (now)                                        | Later: VPS with Docker                                    |

### Portability rules (we WILL move off Vercel/Neon later)

- No Vercel-only APIs inside business logic. Wrap storage, cron, email and queues behind small adapter interfaces in `/src/server/adapters`.
- Standard Postgres only (no Neon-specific SQL features in app code).
- Keep a working `Dockerfile` + `docker-compose.yml` (app + postgres) in the repo from day one, even if unused, so moving to the VPS is a config change, not a rewrite.
- All config through env vars, documented in `.env.example`.
- Time zone: **Asia/Kolkata** for all display and date logic. Store timestamps in UTC.

---

## 2. Roles & permissions

| Role                          | Can do                                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Admin** (founder)           | Everything. Manages users, clients, SOPs, settings, health weights.                                                                                                        |
| **PM – Execution**            | Creates and assigns tasks, creates/edits **Standard SOPs** and **Client Instructions**, does **internal review**, manages spillovers, sees team workload.                  |
| **PM – Client Communication** | Owns the client side: creates/edits **Client Instructions**, sends work for client approval, logs client feedback, marks approved / scheduled / published, writes reports. |
| **Team Member**               | Works on own tasks, ticks SOP checklists, submits for review, comments, attaches files. Cannot edit SOPs, delete tasks, or see reports.                                    |
| **Agent** (future)            | A non-human actor with scoped API permissions. Every action it takes is logged like a human's.                                                                             |

- Permissions live in **one file** (`/src/server/auth/permissions.ts`) as a policy map: `can(user, action, resource)`. No permission checks scattered in components.
- Each client has an assigned **Execution PM** and **Client Comms PM** (editable per client).

---

## 3. Task system — universal pattern

### 3.1 Two kinds of tasks

| Kind        | What                                                                                     | How it's created                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Regular** | Recurring monthly deliverables (posts, reels, stories, carousels, ad creatives, reports) | Generated from the client's **Deliverable Plan** (§5) using the universal pattern                            |
| **Ad-hoc**  | One-off requests (urgent festive post, website change, shoot, pitch deck, client favour) | Created manually through the **Ad-hoc form**. Shown in a separate **Ad-hoc** tab/queue with a distinct badge |

Both kinds use the same pipeline, SOP checklists and review flow. Ad-hoc tasks also carry:

- `requestedBy` (client contact / internal), `requestChannel` (WhatsApp, call, email, meeting)
- `isBillable` (extra to package?) and optional `estimatedHours`
- `reason` (short text: why it's outside the plan)

### 3.2 Universal task pattern (regular tasks)

Every regular task follows one naming and structure standard so nobody invents their own format.

**Task code (auto, unique, never edited):**

```
{CLIENT_CODE}-{YYMM}-{TYPE_CODE}-{NN}
e.g.  BIO-2601-RL-03   → Biotane, Jan 2026, Reel #3
      AMZ-2601-PS-12   → Amazone, Jan 2026, Post #12
Ad-hoc: {CLIENT_CODE}-{YYMM}-AH-{NN}
```

- `CLIENT_CODE`: 3 letters, set on the client record, unique.
- `TYPE_CODE` table in settings: PS = Post, RL = Reel, ST = Story, CR = Carousel, AD = Ad Creative, VS = Video Shoot, WB = Website, RP = Report, OT = Other.

**Auto title:** `{Client} · {Platform} · {Type} #{NN} — {Topic}`
e.g. `Biotane · Instagram · Reel #3 — Winter skincare routine`

**Required fields for every task (form won't save without them):**
client, kind, type, platform (if social), assignee, due date, publish date (if `requiresPublishing`), priority, brief.

**Monospace task code** is shown everywhere (cards, calendar, notifications) so people can refer to tasks without confusion ("BIO-2601-RL-03 needs revision").

### 3.3 Status pipeline (state machine)

```
TODO → IN_PROGRESS → IN_REVIEW ⇄ REVISION → APPROVED → SCHEDULED → PUBLISHED → COMPLETED
                ↘ ON_HOLD (from any active status, with a reason) ↗
```

| Status        | Meaning                                                                            | Allowed actor   | Colour    |
| ------------- | ---------------------------------------------------------------------------------- | --------------- | --------- |
| `TODO`        | Created, not started                                                               | PM / Admin      | Slate     |
| `IN_PROGRESS` | Being worked on                                                                    | Assignee        | Cyan      |
| `IN_REVIEW`   | Submitted. `reviewStage` = `INTERNAL` (PM-Execution) or `CLIENT` (PM-Client Comms) | Assignee → PM   | Violet    |
| `REVISION`    | Changes requested. `revisionSource` = `INTERNAL` or `CLIENT`                       | PM              | Amber     |
| `ON_HOLD`     | Blocked (waiting on client content, shoot postponed…). Reason required             | PM              | Grey-blue |
| `APPROVED`    | Client approved                                                                    | PM-Client Comms | Teal      |
| `SCHEDULED`   | Scheduled on platform (date/time set)                                              | PM-Client Comms | Indigo    |
| `PUBLISHED`   | Live. **Post URL required**                                                        | PM-Client Comms | Green     |
| `COMPLETED`   | Fully closed                                                                       | PM / Admin      | Emerald   |

**Implement as a real state machine** in `/src/server/domain/task/transitions.ts`:

- A table of allowed `from → to` transitions, the role allowed to make each, and the **guards** that must pass (e.g., "all SOP items ticked", "post URL present", "revision note present").
- The UI only shows buttons for transitions that are allowed for that user right now.
- The server re-checks every transition (never trust the UI).
- Non-publishing tasks (`requiresPublishing = false`) go `APPROVED → COMPLETED`.

---

## 4. SOPs & Client Instructions (checklists that gate submission)

There are **two types** of checklist sources. Both are managed by **Admin and PMs**.

### 4.1 Standard SOP (process)

- How Monk Media One does a type of work, the same for every client.
- Scoped by **task type** and optionally **platform** (e.g., "Reel SOP – Instagram", "Carousel SOP", "Ad Creative SOP – Meta").
- Example items: _"Exported in 1080×1920"_, _"Safe zones checked for captions"_, _"Brand fonts used"_, _"Spell-checked caption"_, _"Hashtag set added"_, _"File named with task code"_, _"Uploaded to client Drive final folder"_.

### 4.2 Client Instructions

- Specific rules a client has given that must be followed, e.g. _"Never use red in Biotane posts"_, _"Always add disclaimer line at end of caption"_, _"Logo bottom-right only"_, _"No faces in thumbnails"_.
- Scoped to a **client**, and optionally narrowed by task type / platform (e.g., only for Reels).
- Shown prominently on the client page and inside every task for that client (highlighted panel, different colour from Standard SOP so they stand out).

### 4.3 How the checklist works on a task

1. When a task is created (or moves to `IN_PROGRESS`), the system builds its checklist = **matching Standard SOP items + matching Client Instruction items**.
2. Items are **snapshotted** onto the task (text + SOP version), so later SOP edits don't silently change work in progress.
   - If an SOP is edited while tasks are open, show a banner on those tasks: _"SOP updated — 2 new items"_ with a **"Pull latest"** button (PM or assignee).
3. The assignee **must tick every required item** before the **"Submit for review"** button is enabled. Each tick stores who and when.
4. Optional items exist (can be skipped with a short reason).
5. Each item can carry a help link / example image ("see good example").
6. **Reviewer checklist (optional, per SOP):** PM gets a short review checklist on internal review (e.g., _"Matches brief"_, _"Client instructions followed"_). Sending back for revision requires selecting which item(s) failed + a note → this builds data on common mistakes.

### 4.4 SOP management screen (Admin/PM)

- List of Standard SOPs and Client Instructions with filters (client, type, platform, active).
- Create / edit / reorder items (drag), mark required vs optional, activate/deactivate.
- **Versioning:** every save creates a new version; view history and who changed what.
- "Preview checklist" for a given client + type + platform combination.

---

## 5. Brand Deliverables — plan, calendar & tracking

### 5.1 Deliverable Plan (per client, per month)

- Defines what we promised: e.g. _Jan 2026 — Instagram: 12 posts, 8 reels, 15 stories; LinkedIn: 4 posts; 1 monthly report._
- Set once as the client's **package default**; copy forward each month and adjust.
- **"Generate tasks from plan"** creates all regular tasks with the universal pattern (§3.2), spread across the month by a configurable rhythm (e.g., posts Mon/Wed/Fri, reels Tue/Sat). PM reviews in the bulk table before confirming.

### 5.2 Deliverables Tracker

Per client, per month — progress bars per deliverable line:

| Deliverable | Planned | In progress | In review | Approved | Published | Spilled | Status    |
| ----------- | ------- | ----------- | --------- | -------- | --------- | ------- | --------- |
| IG Reels    | 8       | 2           | 1         | 1        | 3         | 1       | 🟡 Behind |

- Overall % delivered, on-track / behind indicator based on how far into the month we are.
- Admin view: **all clients' trackers on one screen**, sorted by most behind.

### 5.3 Brand Deliverables Calendar

- **Per client calendar** (on client page) and a **master calendar** across all brands (filter by client, PM, platform, status, assignee).
- Items placed on publish date (fallback due date), **coloured by status**, show task code, platform icon, type and **assignee avatar**.
- Legend with counts per status for the visible range.
- Drag to reschedule (logs activity; if it moves into next month it's treated as spillover — see §6).
- Read-only **client share link** (secret token, no login) for monthly plan approval.

---

## 6. Spillover handling

Some tasks slip past their due date or month because of client delays, missing content, long revisions, capacity, shoot postponements, etc. We need to record this and fix it, not hide it.

- **Auto-detection (daily cron):** any regular task not `PUBLISHED`/`COMPLETED` after its due date is flagged **Overdue**; at month end, unfinished tasks of that month are flagged **Spilled over**.
- **Spillover action (PM/Admin):** move one or many tasks (bulk) to a new due/publish date — same month or next month — with a **required reason**:
  - Client content/inputs not received
  - Client approval delayed
  - Multiple revisions
  - Shoot postponed
  - Internal capacity
  - Strategy/brief changed by client
  - Other (note required)
- Task keeps `originalDueDate`, gets `spilloverCount++`, `spilloverReason`, `spilledFromMonth`.
- **Which month does it count for?** Setting per client: count against the _original_ month (default, so trackers show the real shortfall) or _carry into new month_.
- Spilled tasks show a small **"↪ spilled"** badge with a tooltip (reason, original date).
- **Edit provisions:** PM can change dates, reassign, split a task, or cancel it (cancel requires reason, stays in history).
- **Reporting:** spillover count and reasons per client and per team member in reports and health score. "Client-caused" vs "agency-caused" reasons tracked separately (important for client conversations).

---

## 7. Screens

### 7.1 Admin Home (Command Center)

- **Status count cards** (clickable → filtered list): All · Pending · Overdue · In Review (Internal / Client) · Revisions · On Hold · Approved (ready to schedule) · Scheduled · Published · Completed · Spilled this month.
- Time toggle: This week / This month / All time.
- **Today across the team** (grouped by person).
- **Team workload strip** (avatar, today count, overdue count).
- **Deliverables at risk** (clients behind on plan).
- **Clients needing attention** (health Amber/Red).
- **Upcoming publishes (next 7 days).**
- **Command palette (⌘K / Ctrl+K)**: jump to any client, task code, person; quick-create task.

### 7.2 Tasks (team view)

- **Default = TODAY.** One **card per team member** (horizontal scroll on desktop, stacked on mobile).
- Each card: avatar, name, role, today / overdue / revision counts, task list sorted by due time → priority.
- **Tabs:** Today (default) · Tomorrow · Day After · This Week · This Month · Custom.
- **Separate tab: Ad-hoc** (all ad-hoc tasks, any date).
- **Filters (combinable, saved in URL):** client, assignee, status, kind (regular/ad-hoc), type, platform, priority, overdue only, spilled only, search (title or task code).
- **Assignee highlight everywhere:** avatar + name + personal colour on every task chip.
- Views: By Person (default) · By Status (Kanban) · List (table).

### 7.3 Clients list

Columns: logo + name + client code · total tasks (month) · pending · overdue · in revision · spilled · deliverables % · health badge · PMs · next publish · package. Sort, filter (health, PM, status).

### 7.4 Client detail

**Header:** name, code, logo, industry, package, start date, Execution PM, Client Comms PM, contact (name, WhatsApp, email), status.

**Quick links:** **Drive Folder** (plus Brand Kit / Raw / Finals sub-links), social handles, website, ads account, brand guidelines.

**Client Instructions panel** (always visible, highlighted): active client instructions with "+ Add" for Admin/PM.

**Tabs:**

1. **Calendar** (default) — §5.3
2. **Deliverables** — plan + tracker (§5.1, §5.2)
3. **Tasks** — regular + ad-hoc, filters
4. **Reports** — §7.6
5. **Health** — §7.5
6. **Notes & Activity** — client conversation log (call / WhatsApp / email / meeting) + activity feed

**New Task (bulk):**

- Spreadsheet-like table: add many rows at once; duplicate row; delete row.
- **Paste from Google Sheets/Excel** creates rows instantly.
- **Generate from Deliverable Plan**, **Copy last month**, **Apply template**.
- Separate **"+ Ad-hoc task"** button (short form, §3.1 fields).
- Validate all rows with Zod, create in one transaction, show "18 tasks created".

### 7.5 Client Health

Score 0–100, recalculated daily (cron) and on task changes. Weights configurable in Settings.

| Factor                                                       | Default weight |
| ------------------------------------------------------------ | -------------- |
| On-time delivery %                                           | 30%            |
| Deliverables completion vs plan                              | 20%            |
| Overdue tasks                                                | 15%            |
| Client revision rate                                         | 10%            |
| Client approval turnaround                                   | 10%            |
| Spillovers (client-caused vs agency-caused shown separately) | 5%             |
| Manual PM relationship rating (1–5, monthly)                 | 10%            |

🟢 80–100 · 🟡 60–79 · 🔴 <60. Manual flags: Payment pending, Unhappy, Renewal due. Monthly history + trend line.

### 7.6 Reports (per client)

- Auto monthly delivery report: planned vs delivered, published list with links, on-time %, revisions, spillovers with reasons, ad-hoc work done (billable highlighted).
- Manual section for performance numbers (reach, engagement, followers, spend, leads).
- PDF export with Monk Media One branding. History list.

### 7.7 Team & PM dashboards

- Team list: avatar, roles, colour, active, overdue, completed this month, SOP first-pass rate (% of tasks approved without internal revision).
- **PM-Execution dashboard:** internal review queue, unassigned tasks, workload by person, overdue by person, spillover queue, most-failed SOP items this month.
- **PM-Client Comms dashboard:** "Send to client" queue, "Waiting on client" (days waiting), ready to schedule, today's publishes, clients with no update in 7+ days, client-caused spillovers.

### 7.8 Task detail (side panel + full page)

- Task code, title, client, kind, type, platform, priority, assignee (+ collaborators), due/publish dates, original due date if spilled.
- Brief, caption, hashtags.
- **Checklist section:** Standard SOP items and **Client Instructions** (visually distinct), tick state, who/when.
- Files (links: Drive / Canva / Frame.io; uploads via storage adapter).
- **Next-step bar:** one clear primary button for the user's next allowed action, with blocked actions explaining why (_"Tick 3 remaining checklist items to submit"_).
- Comments with @mentions. Activity log. Revision count + history of failed checklist items.

### 7.9 Settings (Admin)

Users & roles, client codes, task type codes, status colours, health weights, spillover reasons list, posting rhythm defaults, notification preferences, feature flags.

---

## 8. Mistake-proofing (built into everything)

1. **State machine with guards** — no illegal status jumps (§3.3).
2. **Checklist gating** — can't submit until required SOP + client instruction items are ticked (§4.3).
3. **Required fields** per task type; can't save incomplete tasks.
4. **Required notes** for revision, on-hold, spillover, cancel.
5. **Publish requires URL**; schedule requires date-time.
6. **Client instructions always visible** inside the task — they can't be missed.
7. **Duplicate guard** — warn if a task with the same client + type + publish date already exists.
8. **Due-date sanity** — warn on weekends/holidays (configurable holiday list) and if publish date is before due date.
9. **Workload warning** — warn when assigning to someone already over a daily limit (configurable).
10. **One clear next step** per user per task (next-step bar).
11. **Soft delete only** + full audit log; nothing silently disappears.
12. **Daily nudges** (Phase 3): overdue, waiting-on-you, SOP updated.

---

## 9. Data model (draft — propose final Prisma schema at Checkpoint 0)

```
User                 id, name, email, passwordHash, roles[], colour, avatarUrl, dailyTaskLimit, isActive
Agent (future)       id, name, scopes[], apiKeyHash, isActive
Client               id, name, code(3, unique), logoUrl, industry, status, packageDescription, startDate,
                     driveFolderUrl, driveLinks(json), socialLinks(json), contactName, contactPhone,
                     contactEmail, executionPmId, commsPmId, spilloverCountsAgainst(ORIGINAL|NEW), shareToken

DeliverablePlan      id, clientId, month(YYYY-MM), isLocked
DeliverableLine      id, planId, platform, type, quantity, rhythm(json)

Task                 id, code(unique), clientId, kind(REGULAR|ADHOC), deliverableLineId?, title, type, platform,
                     priority, status, reviewStage, revisionSource, assigneeId, dueDate, publishDate,
                     originalDueDate, requiresPublishing, brief, caption, publishedUrl, revisionCount,
                     spilloverCount, spilloverReason, spilledFromMonth, onHoldReason,
                     requestedBy?, requestChannel?, isBillable?, estimatedHours?, adhocReason?,
                     createdByType(USER|AGENT), createdById, deletedAt, createdAt, updatedAt
TaskCollaborator     taskId, userId
TaskFile             id, taskId, url, label, storageKey?, uploadedById

Sop                  id, kind(STANDARD|CLIENT), clientId?, title, taskTypes[], platforms[], version, isActive
SopItem              id, sopId, text, isRequired, order, helpUrl?, phase(SUBMIT|REVIEW)
SopVersion           id, sopId, version, snapshot(json), changedById, createdAt
TaskChecklistItem    id, taskId, sopItemId, sopKind, textSnapshot, sopVersion, isRequired, phase,
                     checkedById?, checkedAt?, skippedReason?, failedInReview(bool)

Comment              id, taskId, authorType(USER|AGENT), authorId, body, createdAt
ActivityLog          id, entityType, entityId, actorType(USER|AGENT|SYSTEM), actorId, action,
                     fromStatus?, toStatus?, data(json), note?, createdAt
DomainEvent (outbox) id, type, payload(json), createdAt, processedAt?, attempts
TaskTemplate         id, clientId?, name, rows(json)
ClientHealthSnapshot id, clientId, month, score, breakdown(json), manualRating, flags[]
Report               id, clientId, month, data(json), pdfUrl, createdById
ClientNote           id, clientId, authorId, channel, body, createdAt
Setting              key, value(json)
```

---

## 10. UI direction — futuristic, techy, still easy to use

**Feel:** a mission-control / command-center look. Calm and readable for all-day use, with techy details on top.

- **Dark-first** theme (deep navy/graphite `#0A0F1C`-ish background), optional light mode.
- **Accent:** electric cyan → violet gradient for primary actions and focus rings; status colours from §3.3 with a soft glow on badges.
- **Surfaces:** subtle glassmorphism cards (light blur, 1px translucent borders), faint grid / dot-matrix background pattern on the dashboard.
- **Typography:** clean sans (Inter / Geist) for UI; **monospace (Geist Mono / JetBrains Mono) for task codes, counts, timestamps.**
- **Icons:** Lucide, with **subtle Framer Motion micro-animations**: gentle hover lift/rotate, checkmark draw-in when ticking SOP items, pulse dot on "live"/overdue, smooth count-up on dashboard numbers, soft slide-in for side panels.
- **Motion rules:** short (150–300 ms), never blocking, **respect `prefers-reduced-motion`**.
- Skeleton shimmer loaders, animated progress bars on deliverable trackers, toast notifications with icons.
- **Command palette (⌘K)** and keyboard shortcuts (N = new task, / = search, G then T = Tasks…).
- Mobile-friendly: team checks tasks on phones; the tasks page and task detail must work well at 375 px.
- Accessibility: contrast AA minimum even in dark mode; don't communicate status by colour alone (icon + label too).
- Build a small **design system** first (tokens, Button, Card, Badge, StatusPill, Avatar, TaskChip, ChecklistItem, ProgressBar) and use only these components in pages.

---

## 11. Architecture for a future agentic system

Build these from day one so agents can be added later:

1. **Domain service layer** — all business logic lives in `/src/server/domain/*` (e.g., `createTasks`, `transitionTask`, `tickChecklistItem`, `spilloverTasks`). UI Server Actions, REST routes, cron jobs and future agents **all call the same functions**. No business logic in React components.
2. **Zod schemas as contracts** — every domain function has a typed input schema. These later become agent tool definitions (MCP / function calling) with little extra work.
3. **Actor model** — every function takes an `actor` (`USER | AGENT | SYSTEM`); permissions and logs work the same for all.
4. **Domain events + outbox** — every important change writes a `DomainEvent` (`task.created`, `task.submitted`, `task.status_changed`, `task.spilled`, `sop.updated`, `client.health_changed`…). A dispatcher processes them → webhooks (n8n), notifications, and later agent triggers.
5. **Versioned REST API** (`/api/v1/...`) with API-key auth for external tools/agents, built on the same domain layer.
6. **Webhook settings** — register outbound webhook URLs per event type (for n8n now, agents later).
7. **Feature flags** (`Setting` table) to switch new/AI features on per user or globally.
8. **Agent hooks to plan for (don't build yet, leave clean extension points):**
   - SOP checker agent (reviews files/captions against checklist before PM review)
   - Caption & hashtag drafter
   - Monthly plan generator from client brief
   - Approval chaser (WhatsApp/email reminders to clients)
   - Report writer
   - Spillover risk predictor

### Folder structure (suggested)

```
/src
  /app                 → routes, pages, layouts (UI only)
  /components          → design system + feature components
  /server
    /domain            → task, sop, deliverable, client, health, report (business logic)
    /auth              → session, permissions policy
    /adapters          → storage, email, cron, queue (swappable: Vercel ↔ VPS)
    /events            → domain events, outbox dispatcher, webhooks
    /api               → v1 REST handlers (thin, call domain)
  /lib                 → utils, date (Asia/Kolkata), zod schemas
/prisma                → schema, migrations, seed
```

---

## 12. Build phases & checkpoints

### Phase 0 — Foundation

1. Repo setup, TypeScript strict, ESLint/Prettier, env handling, `.env.example`.
2. Neon connection (pooled + direct), Prisma schema v1, seed script.
3. Auth + roles + permissions policy file.
4. Design system & theme (§10) with a component showcase page.
5. Domain layer skeleton, activity log, domain events table.
6. Vercel deploy (preview + production), Dockerfile kept ready.
   ✅ **CHECKPOINT 0:** show Prisma schema, folder structure, theme showcase, deployed URL.

### Phase 1 — Core workflow

1. Clients CRUD (with client code) + clients list with counts.
2. Task model with universal pattern (codes, auto titles) + state machine & guards.
3. Bulk New Task table (rows, paste from sheet) + Ad-hoc task form.
4. Tasks page: per-person cards, Today default, tabs, Ad-hoc tab, filters, assignee highlight.
5. Task detail with next-step bar, comments, files (links), activity.
6. Admin Home command center with count cards.
   ✅ **CHECKPOINT 1**

### Phase 2 — Process control

1. Standard SOPs + Client Instructions management with versioning.
2. Checklist snapshot on tasks, gating submission, "Pull latest", reviewer checklist with failed-item tracking.
3. Client Instructions panel on client page and task detail.
4. Internal → client review hand-off between the two PMs; PM dashboards.
   ✅ **CHECKPOINT 2**

### Phase 3 — Deliverables & spillover

1. Deliverable Plans + generate tasks from plan + copy forward.
2. Deliverables tracker (per client + all-clients view).
3. Client calendar + master brand calendar (status colours, drag to reschedule, share link).
4. Spillover detection cron, bulk spillover action with reasons, badges, setting for which month it counts against.
   ✅ **CHECKPOINT 3**

### Phase 4 — Insight

1. Client health score + history + manual rating/flags.
2. Monthly reports + PDF export.
3. Team stats (on-time %, SOP first-pass rate, spillovers).
4. ⌘K command palette + keyboard shortcuts.
   ✅ **CHECKPOINT 4**

### Phase 5 — Automation & agent readiness

1. Outbox dispatcher + outbound webhooks (n8n) + notification settings.
2. Daily digest + nudges (via n8n → WhatsApp/email).
3. `/api/v1` with API keys; Agent actor type.
4. Optional: Postiz integration (approved → scheduled → published with URL back).
   ✅ **CHECKPOINT 5**

---

## 13. Quality bar

- Task list and calendar load under 1 s with ~5,000 tasks (indexes on clientId, assigneeId, status, dueDate, publishDate).
- Unit tests for the state machine, checklist gating, task code generation and spillover logic. These are the core rules and must not break.
- Seed data: 5 clients with codes, Standard SOPs for each task type, sample client instructions, deliverable plans, ~200 tasks across all statuses including spilled and ad-hoc, team members (Pranjal, Bhavik, Ayush, Sarvesh, Bhargavi, 2 PMs, Admin).
- `README.md`: local setup, Neon setup, Vercel deploy, and "how to move to VPS" notes.

## 14. Working rules for Claude Code

- Read this whole plan before starting. Ask questions about anything unclear **before** coding.
- Stop at every ✅ CHECKPOINT with a summary, screenshots/route list, and test steps.
- Ask before adding any dependency or third-party service not listed here.
- Never put business logic in components; always go through `/src/server/domain`.
- Don't rename statuses, task-code formats or SOP types without asking — the whole agency will rely on them.
- Keep everything portable (no hard Vercel/Neon lock-in).
