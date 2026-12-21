import "server-only";
import { db } from "@/server/db";
import { monthKey, todayKey, toDateKey } from "@/lib/date";
import { recalcHealth } from "@/server/domain/health/service";
import { notifyFromEvent } from "@/server/domain/notify/service";
import { deliverEvent } from "@/server/domain/webhook/service";
import { onEvent } from "./dispatcher";

/*
 * Outbox consumers. Handlers must be idempotent: an event is retried (up to
 * the dispatcher's limit) when any handler throws.
 */

let registered = false;
export function registerHandlers() {
  if (registered) return;
  registered = true;

  // Client health follows task changes (PLAN §7.5).
  for (const type of [
    "task.created",
    "task.status_changed",
    "task.spilled",
    "task.rescheduled",
    "task.cancelled",
  ] as const) {
    onEvent(type, async (e) => {
      const taskId = (e.payload as { taskId?: string }).taskId;
      if (!taskId) return;
      const t = await db.task.findUnique({
        where: { id: taskId },
        select: { clientId: true, dueDate: true, publishDate: true },
      });
      if (!t) return;
      const months = new Set([
        monthKey(todayKey()),
        monthKey(toDateKey(t.publishDate ?? t.dueDate)),
      ]);
      for (const m of months) await recalcHealth(t.clientId, m);
    });
  }

  // In-app notifications + nudges forwarded to n8n.
  for (const type of [
    "task.assigned",
    "comment.created",
    "task.submitted",
    "task.status_changed",
    "task.spilled",
  ] as const)
    onEvent(type, notifyFromEvent);

  // Outbound webhooks get everything they subscribe to.
  onEvent("*", deliverEvent);
}
