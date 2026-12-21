import { api } from "@/server/api/v1";
import { listEvents } from "@/server/domain/agent/events";

/** GET /api/v1/events?after=<eventId>&limit=50 — poll the outbox (scope events.read). */
export const GET = api(async ({ agent, url }) =>
  listEvents(agent, {
    after: url.searchParams.get("after") ?? undefined,
    limit: Number(url.searchParams.get("limit") ?? 50),
    type: url.searchParams.get("type") ?? undefined,
  }),
);
