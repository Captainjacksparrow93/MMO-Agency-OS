import "server-only";
import type { TaskStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { assertCan, can } from "@/server/auth/permissions";
import { fromDateKey, todayKey } from "@/lib/date";
import type { Actor } from "../actor";
import { OPEN_STATUSES, TASK_STATUSES } from "./status";

/** Tasks visible to the actor: everyone's for PMs/Admin, own/collaborating for team members. */
export function visibleTaskWhere(actor: Actor): Prisma.TaskWhereInput {
  const base: Prisma.TaskWhereInput = { deletedAt: null, cancelledAt: null };
  if (can(actor, "task.viewAll") || actor.type !== "USER") return base;
  return {
    ...base,
    OR: [{ assigneeId: actor.id }, { collaborators: { some: { userId: actor.id } } }],
  };
}

export type StatusCounts = Record<TaskStatus, number> & {
  ALL: number;
  OVERDUE: number;
  ADHOC_OPEN: number;
};

/** Status count cards for the command center. */
export async function getStatusCounts(actor: Actor): Promise<StatusCounts> {
  assertCan(actor, "task.view");
  const where = visibleTaskWhere(actor);
  const [grouped, overdue, adhoc] = await Promise.all([
    db.task.groupBy({ by: ["status"], where, _count: { _all: true } }),
    db.task.count({
      where: {
        ...where,
        status: { in: [...OPEN_STATUSES] },
        dueDate: { lt: fromDateKey(todayKey()) },
      },
    }),
    db.task.count({ where: { ...where, kind: "ADHOC", status: { in: [...OPEN_STATUSES] } } }),
  ]);
  const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
  for (const g of grouped) counts[g.status] = g._count._all;
  const ALL = Object.values(counts).reduce((a, b) => a + b, 0);
  return { ...counts, ALL, OVERDUE: overdue, ADHOC_OPEN: adhoc };
}
