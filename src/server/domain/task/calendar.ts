import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { Platform, TaskStatus } from "@/generated/prisma/enums";
import { db } from "@/server/db";
import { assertCan, can } from "@/server/auth/permissions";
import { emitEvent } from "@/server/events/emit";
import { fromDateKey, monthKey, toDateKey, todayKey } from "@/lib/date";
import { logActivity } from "../activity";
import type { Actor } from "../actor";
import { notFound } from "../errors";
import { monthGrid } from "../deliverable/schedule";
import { visibleTaskWhere } from "./queries";
import { OPEN_STATUSES, TASK_STATUSES } from "./status";

export type CalendarFilters = {
  month: string;
  client?: string;
  pm?: string;
  platform?: Platform;
  status?: TaskStatus;
  assignee?: string;
};

export type CalendarItem = {
  id: string;
  code: string;
  title: string;
  date: string;
  dueDate: string;
  dateKind: "publish" | "due";
  status: TaskStatus;
  reviewStage: string | null;
  platform: Platform | null;
  typeName: string;
  kind: "REGULAR" | "ADHOC";
  overdue: boolean;
  spilled: boolean;
  client: { code: string; name: string };
  assignee: { id: string; name: string; colour: string; avatarUrl: string | null } | null;
  canMove: boolean;
};

/** Items placed on publish date (fallback due date), PLAN §5.3. */
export async function getCalendar(actor: Actor, f: CalendarFilters) {
  assertCan(actor, "task.view");
  const grid = monthGrid(f.month);
  const from = fromDateKey(grid[0]!);
  const to = fromDateKey(grid.at(-1)!);
  const and: Prisma.TaskWhereInput[] = [
    visibleTaskWhere(actor),
    {
      OR: [
        { publishDate: { gte: from, lte: to } },
        { publishDate: null, dueDate: { gte: from, lte: to } },
      ],
    },
  ];
  if (f.client) and.push({ client: { code: f.client } });
  if (f.pm) and.push({ client: { OR: [{ executionPmId: f.pm }, { commsPmId: f.pm }] } });
  if (f.platform) and.push({ platform: f.platform });
  if (f.status) and.push({ status: f.status });
  if (f.assignee) and.push({ assigneeId: f.assignee });
  const today = todayKey();
  const rows = await db.task.findMany({
    where: { AND: and },
    orderBy: [{ publishDate: "asc" }, { dueDate: "asc" }, { code: "asc" }],
    take: 2000,
    select: {
      id: true,
      code: true,
      title: true,
      topic: true,
      status: true,
      reviewStage: true,
      platform: true,
      kind: true,
      dueDate: true,
      publishDate: true,
      spilloverCount: true,
      spilledFromMonth: true,
      assigneeId: true,
      type: { select: { name: true } },
      client: { select: { code: true, name: true, executionPmId: true, commsPmId: true } },
      assignee: { select: { id: true, name: true, colour: true, avatarUrl: true } },
      collaborators: { select: { userId: true } },
    },
  });
  const items: CalendarItem[] = rows.map((t) => {
    const due = toDateKey(t.dueDate);
    const open = (OPEN_STATUSES as readonly string[]).includes(t.status);
    return {
      id: t.id,
      code: t.code,
      title: t.title,
      date: t.publishDate ? toDateKey(t.publishDate) : due,
      dueDate: due,
      dateKind: t.publishDate ? "publish" : "due",
      status: t.status,
      reviewStage: t.reviewStage,
      platform: t.platform,
      typeName: t.type.name,
      kind: t.kind,
      overdue: open && due < today,
      spilled: t.spilloverCount > 0 || !!t.spilledFromMonth,
      client: { code: t.client.code, name: t.client.name },
      assignee: t.assignee,
      canMove:
        open &&
        can(actor, "task.edit", {
          assigneeId: t.assigneeId,
          collaboratorIds: t.collaborators.map((c) => c.userId),
          executionPmId: t.client.executionPmId,
          commsPmId: t.client.commsPmId,
        }),
    };
  });
  const inMonth = items.filter((i) => monthKey(i.date) === f.month);
  const legend = Object.fromEntries(
    TASK_STATUSES.map((s) => [s, inMonth.filter((i) => i.status === s).length]),
  ) as Record<TaskStatus, number>;
  return {
    grid,
    items,
    legend,
    total: inMonth.length,
    today,
    canSpill: can(actor, "task.spillover"),
  };
}

/* ───────────────────────── client share link ───────────────────────── */

const CLIENT_STATUS: Record<TaskStatus, string> = {
  TODO: "Planned",
  IN_PROGRESS: "In production",
  ON_HOLD: "On hold",
  IN_REVIEW: "In production",
  REVISION: "In production",
  APPROVED: "Approved",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Live",
  COMPLETED: "Live",
};

/**
 * Read-only monthly calendar for the client (no login; secret token in the
 * URL). Internal details (assignees, notes, internal review) never leave.
 */
export async function getSharedCalendar(token: string, month: string) {
  if (!/^[\w-]{10,80}$/.test(token)) return null;
  const client = await db.client.findFirst({
    where: { shareToken: token, deletedAt: null },
    select: { id: true, name: true, code: true, logoUrl: true },
  });
  if (!client) return null;
  const grid = monthGrid(month);
  const tasks = await db.task.findMany({
    where: {
      clientId: client.id,
      deletedAt: null,
      cancelledAt: null,
      OR: [
        { publishDate: { gte: fromDateKey(grid[0]!), lte: fromDateKey(grid.at(-1)!) } },
        {
          publishDate: null,
          dueDate: { gte: fromDateKey(grid[0]!), lte: fromDateKey(grid.at(-1)!) },
        },
      ],
    },
    orderBy: [{ publishDate: "asc" }, { dueDate: "asc" }],
    select: {
      id: true,
      topic: true,
      status: true,
      reviewStage: true,
      sentToClientAt: true,
      platform: true,
      publishDate: true,
      dueDate: true,
      publishedUrl: true,
      type: { select: { name: true } },
    },
  });
  return {
    client,
    grid,
    items: tasks.map((t) => ({
      id: t.id,
      date: toDateKey(t.publishDate ?? t.dueDate),
      title: t.topic || t.type.name,
      typeName: t.type.name,
      platform: t.platform,
      label:
        t.status === "IN_REVIEW" && t.reviewStage === "CLIENT" && t.sentToClientAt
          ? "Awaiting your approval"
          : CLIENT_STATUS[t.status],
      status: t.status,
      liveUrl: t.status === "PUBLISHED" || t.status === "COMPLETED" ? t.publishedUrl : null,
    })),
  };
}

export async function regenerateShareToken(actor: Actor, clientId: string) {
  const client = await db.client.findFirst({ where: { id: clientId, deletedAt: null } });
  if (!client) throw notFound("Client");
  assertCan(actor, "client.edit", {
    executionPmId: client.executionPmId,
    commsPmId: client.commsPmId,
  });
  const shareToken = randomUUID().replace(/-/g, "");
  await db.$transaction(async (tx) => {
    await tx.client.update({ where: { id: client.id }, data: { shareToken } });
    await logActivity(tx, actor, {
      entityType: "client",
      entityId: client.id,
      action: "client.share_link_reset",
    });
    await emitEvent(tx, actor, "client.updated", { clientId: client.id, fields: ["shareToken"] });
  });
  return { shareToken };
}
