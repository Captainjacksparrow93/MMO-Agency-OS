# Domain layer

All business logic lives here. UI Server Actions, `/api/v1` routes, cron jobs
and future AI agents call **the same functions** (PLAN §11).

Rules:

1. Every function takes an `actor: Actor` (USER | AGENT | SYSTEM) first.
2. Every input is validated with a Zod schema from `src/lib/schemas/*` —
   those schemas double as future agent tool definitions.
3. Check permissions with `assertCan(actor, action, resource)` from
   `server/auth/permissions.ts` — never in components.
4. Writes happen in one `db.$transaction`, which also calls `logActivity(...)`
   and `emitEvent(...)` with the same `tx`, so the audit log and outbox are
   always consistent with the change.
5. Throw `DomainError` (see `errors.ts`) for expected failures.
6. Pure rules (task codes, state machine) have no DB/framework imports and are
   unit-tested in `/tests` (`pnpm test`).

| Module                                             | Status                                 |
| -------------------------------------------------- | -------------------------------------- |
| `task/codes.ts`                                    | ✅ code + title format (pure)          |
| `task/codes.server.ts`                             | ✅ atomic code minting                 |
| `task/transitions.ts`                              | ✅ state machine table + guards (pure) |
| `task/status.ts`                                   | ✅ status metadata                     |
| `task/queries.ts`                                  | ✅ visibility + status counts          |
| `user/credentials.ts`                              | ✅ login verification                  |
| `task/service.ts` (create, transition, tick)       | Phase 1–2                              |
| `client`, `sop`, `deliverable`, `health`, `report` | Phases 1–4                             |
