import "server-only";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import { daysInMonth, fromDateKey, istDateKey, monthKey, toDateKey, todayKey } from "@/lib/date";
import { CLIENT_CAUSED_REASONS } from "@/lib/labels";
import type { Actor } from "../actor";
import { firstPassRate } from "../health/score";
import { OPEN_STATUSES } from "../task/status";

/**
 * Team list stats (PLAN §7.7): per person, open/overdue load, completed this
 * month, on-time %, SOP first-pass rate (approved internally without an
 * internal revision) and spillovers split by who caused them.
 */
export async function getTeamStats(actor: Actor, month = monthKey(todayKey())) {
  assertCan(actor, "workload.view");
  const today = todayKey();
  const from = fromDateKey(`${month}-01`);
  const to = fromDateKey(`${month}-${String(daysInMonth(month)).padStart(2, "0")}`);
  const start = new Date(`${month}-01T00:00:00+05:30`);
  const end = new Date(
    `${month}-${String(daysInMonth(month)).padStart(2, "0")}T23:59:59.999+05:30`,
  );
  const live = { deletedAt: null, cancelledAt: null };

  const [users, open, monthTasks, failures] = await Promise.all([
    db.user.findMany({
      where: { deletedAt: null },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        title: true,
        roles: true,
        colour: true,
        avatarUrl: true,
        isActive: true,
        dailyTaskLimit: true,
      },
    }),
    db.task.findMany({
      where: { ...live, status: { in: [...OPEN_STATUSES] }, assigneeId: { not: null } },
      select: { assigneeId: true, dueDate: true },
    }),
    db.task.findMany({
      where: {
        ...live,
        assigneeId: { not: null },
        OR: [
          { publishDate: { gte: from, lte: to } },
          { publishDate: null, dueDate: { gte: from, lte: to } },
          { spilledFromMonth: month },
        ],
      },
      select: {
        id: true,
        assigneeId: true,
        status: true,
        dueDate: true,
        publishDate: true,
        revisionCount: true,
        spilloverCount: true,
        spilloverReason: true,
        spilledFromMonth: true,
      },
    }),
    db.checklistFailure.groupBy({
      by: ["taskId"],
      where: { createdAt: { gte: start, lte: end } },
      _count: { _all: true },
    }),
  ]);
  const ids = monthTasks.map((t) => t.id);
  const logs = ids.length
    ? await db.activityLog.findMany({
        where: {
          entityType: "task",
          entityId: { in: ids },
          action: "task.status_changed",
          createdAt: { lte: end },
        },
        orderBy: { createdAt: "asc" },
        select: { entityId: true, toStatus: true, createdAt: true, data: true },
      })
    : [];
  const tr = (d: unknown) => (d as { transition?: string } | null)?.transition;
  const doneAt = new Map<string, Date>();
  const approvedAt = new Map<string, Date>();
  const revisedBefore = new Map<string, Date[]>();
  for (const l of logs) {
    if ((l.toStatus === "PUBLISHED" || l.toStatus === "COMPLETED") && !doneAt.has(l.entityId))
      doneAt.set(l.entityId, l.createdAt);
    if (tr(l.data) === "approve_internal") approvedAt.set(l.entityId, l.createdAt);
    if (tr(l.data) === "request_revision_internal")
      revisedBefore.set(l.entityId, [...(revisedBefore.get(l.entityId) ?? []), l.createdAt]);
  }
  const failuresByTask = new Map(failures.map((f) => [f.taskId, f._count._all]));
  const anchor = (t: (typeof monthTasks)[number]) => toDateKey(t.publishDate ?? t.dueDate);
  const isDone = (s: string) => s === "PUBLISHED" || s === "COMPLETED";
  const pastInternal = ["APPROVED", "SCHEDULED", "PUBLISHED", "COMPLETED"];

  const rows = users.map((u) => {
    const mineOpen = open.filter((t) => t.assigneeId === u.id);
    const mine = monthTasks.filter((t) => t.assigneeId === u.id);
    const inMonth = mine.filter((t) => anchor(t).slice(0, 7) === month);
    const done = inMonth.filter((t) => isDone(t.status));
    const onTime = done.filter((t) => {
      const at = doneAt.get(t.id);
      return at ? istDateKey(at) <= anchor(t) : t.spilloverCount === 0;
    }).length;
    // First pass: tasks approved internally this month (audit log), else tasks past internal review (older data).
    const approved = inMonth
      .filter((t) => {
        const at = approvedAt.get(t.id);
        return at ? at >= start && at <= end : pastInternal.includes(t.status);
      })
      .map((t) => {
        const at = approvedAt.get(t.id);
        const revs = revisedBefore.get(t.id) ?? [];
        return {
          taskId: t.id,
          hadInternalRevision: at ? revs.some((r) => r < at) : t.revisionCount > 0,
        };
      });
    const spilled = mine.filter((t) => t.spilledFromMonth === month);
    const spillsClient = spilled.filter(
      (t) => t.spilloverReason && CLIENT_CAUSED_REASONS.has(t.spilloverReason),
    ).length;
    return {
      user: u,
      open: mineOpen.length,
      overdue: mineOpen.filter((t) => toDateKey(t.dueDate) < today).length,
      completed: done.length,
      onTimePct: done.length ? Math.round((onTime / done.length) * 100) : null,
      firstPassPct: (() => {
        const r = firstPassRate(approved);
        return r === null ? null : Math.round(r * 100);
      })(),
      approvedCount: approved.length,
      failedItems: inMonth.reduce((a, t) => a + (failuresByTask.get(t.id) ?? 0), 0),
      spillsClient,
      spillsAgency: spilled.length - spillsClient,
    };
  });
  return {
    month,
    rows: rows.filter((r) => r.user.isActive || r.open || r.completed),
  };
}
