import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { DbOrTx } from "@/server/db";
import { actorRef, type Actor } from "@/server/domain/actor";
import type { DomainEventMap, DomainEventType } from "./types";

/**
 * Write a domain event to the outbox. Call with the SAME transaction client as
 * the change it describes, so the event exists if and only if the change does.
 */
export async function emitEvent<T extends DomainEventType>(
  tx: DbOrTx,
  actor: Actor,
  type: T,
  payload: DomainEventMap[T],
) {
  await tx.domainEvent.create({
    data: {
      type,
      payload: payload as Prisma.InputJsonValue,
      ...actorRef(actor),
    },
  });
}

/** Bulk variant for batch operations (e.g. creating 18 tasks at once). */
export async function emitEvents<T extends DomainEventType>(
  tx: DbOrTx,
  actor: Actor,
  type: T,
  payloads: DomainEventMap[T][],
) {
  if (!payloads.length) return;
  await tx.domainEvent.createMany({
    data: payloads.map((payload) => ({
      type,
      payload: payload as Prisma.InputJsonValue,
      ...actorRef(actor),
    })),
  });
}
