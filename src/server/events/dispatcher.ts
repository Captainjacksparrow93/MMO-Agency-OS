import "server-only";
import { db } from "@/server/db";
import type { DomainEventType } from "./types";

/**
 * Outbox dispatcher. Picks unprocessed events, hands each to the registered
 * handlers, marks them processed. Called by a cron route (and later a queue
 * worker on the VPS). Handlers must be idempotent: an event can be delivered
 * more than once if a run crashes mid-way.
 *
 * Phase 5 registers handlers for outbound webhooks (n8n), notifications and
 * agent triggers. In Phase 0 there are none, so events are simply marked done.
 */
export type OutboxEvent = {
  id: string;
  type: string;
  payload: unknown;
  createdAt: Date;
  actorType: string;
  actorId: string | null;
  attempts: number;
};
type Handler = (event: OutboxEvent) => Promise<void>;

const handlers = new Map<DomainEventType | "*", Handler[]>();

export function onEvent(type: DomainEventType | "*", handler: Handler) {
  handlers.set(type, [...(handlers.get(type) ?? []), handler]);
}

const MAX_ATTEMPTS = 8;

export async function dispatchPendingEvents(limit = 100, opts: { freshOnly?: boolean } = {}) {
  const events = await db.domainEvent.findMany({
    // freshOnly: follow-up rounds handle newly emitted events without re-trying failures again.
    where: { processedAt: null, attempts: opts.freshOnly ? 0 : { lt: MAX_ATTEMPTS } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let processed = 0;
  let failed = 0;
  for (const event of events) {
    const list = [
      ...(handlers.get(event.type as DomainEventType) ?? []),
      ...(handlers.get("*") ?? []),
    ];
    try {
      for (const h of list) await h(event);
      await db.domainEvent.update({
        where: { id: event.id },
        data: { processedAt: new Date(), attempts: { increment: 1 }, lastError: null },
      });
      processed++;
    } catch (err) {
      failed++;
      await db.domainEvent.update({
        where: { id: event.id },
        data: { attempts: { increment: 1 }, lastError: String(err).slice(0, 1000) },
      });
    }
  }
  return { picked: events.length, processed, failed };
}
