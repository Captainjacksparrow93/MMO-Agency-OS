import "server-only";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import type { Actor } from "../actor";
import { matchesEvent } from "../webhook/sign";

/** Cursor-based read of the outbox for agents that poll instead of receiving webhooks. */
export async function listEvents(
  actor: Actor,
  args: { after?: string; limit?: number; type?: string },
) {
  assertCan(actor, "events.read");
  const limit = Math.min(Math.max(1, args.limit || 50), 100);
  const cursor = args.after
    ? await db.domainEvent.findUnique({
        where: { id: args.after },
        select: { createdAt: true, id: true },
      })
    : null;
  const rows = await db.domainEvent.findMany({
    where: cursor
      ? {
          OR: [
            { createdAt: { gt: cursor.createdAt } },
            { createdAt: cursor.createdAt, id: { gt: cursor.id } },
          ],
        }
      : {},
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: limit * 3,
    select: {
      id: true,
      type: true,
      payload: true,
      actorType: true,
      actorId: true,
      createdAt: true,
    },
  });
  const events = (
    args.type ? rows.filter((r) => matchesEvent(args.type!.split(","), r.type)) : rows
  ).slice(0, limit);
  return { events, next: events.at(-1)?.id ?? args.after ?? null };
}
