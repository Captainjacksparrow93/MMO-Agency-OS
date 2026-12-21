import "server-only";
import { db } from "@/server/db";
import { monthKey, todayKey, toDateKey } from "@/lib/date";
import { recalcHealth } from "@/server/domain/health/service";
import { onEvent } from "./dispatcher";

/*
 * In-app event handlers (the outbox's first consumers). Phase 5 adds outbound
 * webhooks and notifications here. Handlers must be idempotent.
 */

let registered = false;
export function registerHandlers() {
  if (registered) return;
  registered = true;

  // Client health follows task changes (PLAN §7.5 "recalculated … on task changes").
  const taskEvents = [
    "task.created",
    "task.status_changed",
    "task.spilled",
    "task.rescheduled",
    "task.cancelled",
  ] as const;
  for (const type of taskEvents) {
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
}
