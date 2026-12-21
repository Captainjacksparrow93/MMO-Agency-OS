import { NextResponse } from "next/server";
import { z } from "zod";
import {
  TaskRowSchema,
  AdhocTaskSchema,
  CommentSchema,
  TransitionTaskSchema,
} from "@/lib/schemas/task";

/**
 * GET /api/v1 — machine-readable index. Input schemas come straight from the
 * Zod contracts the domain validates with, so they double as agent tool
 * definitions (MCP / function calling). No key needed to read the index.
 */
const schema = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any" });

export function GET() {
  return NextResponse.json({
    name: "Monk OS API",
    version: "v1",
    auth: "Authorization: Bearer mos_live_… (create keys in Settings → API keys; scopes = permission actions)",
    errors: "{ error: { code, message, details? } } with 401/403/404/409/422",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/me",
        scope: null,
        description: "The calling agent and its scopes",
      },
      {
        method: "GET",
        path: "/api/v1/tasks",
        scope: "task.view",
        description:
          "List tasks. Query: client, status (or OPEN), tab (today|week|month|all), assignee, type, platform, priority, overdue=1, spilled=1, q",
      },
      {
        method: "GET",
        path: "/api/v1/tasks/{code}",
        scope: "task.view",
        description:
          "Task with checklist, client instructions, comments and the transitions this key may make",
      },
      {
        method: "POST",
        path: "/api/v1/tasks",
        scope: "task.create",
        description:
          "Create tasks for a client: { client: 'BIO', rows: [TaskRow…] } or { client, adhoc: AdhocTask }. Soft warnings return 409 NEEDS_CONFIRMATION unless confirmWarnings: true",
        input: {
          row: schema(TaskRowSchema),
          adhoc: schema(AdhocTaskSchema.omit({ clientId: true })),
        },
      },
      {
        method: "POST",
        path: "/api/v1/tasks/{code}/transitions",
        scope: "per transition (task.work, task.reviewInternal, …)",
        description: "Move a task through the state machine",
        input: schema(TransitionTaskSchema.omit({ taskId: true })),
      },
      {
        method: "POST",
        path: "/api/v1/tasks/{code}/comments",
        scope: "task.comment",
        description: "Comment (supports @mentions)",
        input: schema(CommentSchema.omit({ taskId: true })),
      },
      {
        method: "PATCH",
        path: "/api/v1/tasks/{code}/checklist/{itemId}",
        scope: "task.work (assignee items) / task.reviewInternal (review items)",
        description: "Tick or untick a checklist item",
        input: {
          type: "object",
          properties: { checked: { type: "boolean" } },
          required: ["checked"],
        },
      },
      {
        method: "GET",
        path: "/api/v1/clients",
        scope: "client.view",
        description: "Clients with this month's numbers",
      },
      {
        method: "GET",
        path: "/api/v1/clients/{code}",
        scope: "client.view",
        description: "Client details and active client instructions",
      },
      {
        method: "GET",
        path: "/api/v1/sops/preview",
        scope: "sop.view",
        description: "Checklist a task would get. Query: type (required), platform, client",
      },
      {
        method: "GET",
        path: "/api/v1/events",
        scope: "events.read",
        description:
          "Poll domain events. Query: after (event id cursor), limit (≤100), type (comma list, task.* ok)",
      },
    ],
    webhooks: {
      signature: "X-Monk-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, `${t}.${rawBody}`)>",
      headers: ["X-Monk-Event", "X-Monk-Delivery (event id — dedupe on it)"],
      body: "{ id, type, createdAt, actor: { type, id }, payload, app: 'monk-os', version: 1 }",
    },
  });
}
