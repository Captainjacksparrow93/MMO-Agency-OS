import { z } from "zod";
import { api, body } from "@/server/api/v1";
import { apiListTask } from "@/server/api/serialize";
import { clientIdByCode } from "@/server/api/lookup";
import { parseTaskFilters } from "@/server/domain/task/filters";
import { listTasks } from "@/server/domain/task/queries";
import { createAdhocTask, createTasks } from "@/server/domain/task/service";

/** GET /api/v1/tasks?client=BIO&status=OPEN&tab=week&assignee=…&q=… (defaults to all dates) */
export const GET = api(async ({ agent, url }) => {
  const params = Object.fromEntries(url.searchParams);
  const f = parseTaskFilters({ tab: "all", ...params, view: "list" });
  const r = await listTasks(agent, f);
  return { tasks: r.tasks.map(apiListTask), truncated: r.truncated };
});

const CreateBody = z.object({
  client: z.string().regex(/^[A-Za-z]{3}$/, "Client code, e.g. BIO"),
  rows: z.array(z.unknown()).min(1).max(100).optional(),
  adhoc: z.record(z.string(), z.unknown()).optional(),
  confirmWarnings: z.boolean().default(false),
});

/** POST /api/v1/tasks { client, rows: [...] } or { client, adhoc: {...} } */
export const POST = api(
  async ({ agent, req }) => {
    const b = CreateBody.parse(await body(req));
    const clientId = await clientIdByCode(b.client);
    if (b.adhoc)
      return createAdhocTask(agent, { ...b.adhoc, clientId, confirmWarnings: b.confirmWarnings });
    return createTasks(agent, { clientId, rows: b.rows ?? [], confirmWarnings: b.confirmWarnings });
  },
  { mutates: true },
);
