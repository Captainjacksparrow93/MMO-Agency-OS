import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { assertCan, can } from "@/server/auth/permissions";
import { emitEvent, emitEvents } from "@/server/events/emit";
import { RescheduleSchema, SpillSchema, SplitTaskSchema } from "@/lib/schemas/deliverable";
import { addDays, daysBetween, fromDateKey, monthKey, toDateKey, todayKey } from "@/lib/date";
import { logActivities, logActivity } from "../activity";
import { systemActor, type Actor } from "../actor";
import { DomainError, forbidden, invalid, notFound } from "../errors";
import { ADHOC_TYPE_CODE, formatTaskTitle, formatTaskCode, parseTaskCode } from "./codes";
import { canSeeTask } from "./service";
import { OPEN_STATUSES } from "./status";

const TASK_INCLUDE = {
  collaborators: { select: { userId: true } },
  client: {
    select: {
      id: true,
      name: true,
      code: true,
      executionPmId: true,
      commsPmId: true,
      spilloverCountsAgainst: true,
    },
  },
  deliverableLine: {
    select: { id: true, typeCode: true, platform: true, plan: { select: { month: true } } },
  },
  type: { select: { name: true } },
} satisfies Prisma.TaskInclude;

const resourceOf = (t: {
  assigneeId: string | null;
  collaborators: { userId: string }[];
  client: { executionPmId: string | null; commsPmId: string | null };
}) => ({
  assigneeId: t.assigneeId,
  collaboratorIds: t.collaborators.map((c) => c.userId),
  executionPmId: t.client.executionPmId,
  commsPmId: t.client.commsPmId,
});

/**
 * Bulk spillover (PLAN §6): move open tasks to a new due date — a fixed date
 * or "shift by N days" — with a required reason. Publish dates move by the
 * same number of days. Keeps originalDueDate, bumps spilloverCount and records
 * the month it slipped from. With the client's setting "carry into new month"
 * the task is re-linked to the matching line of the new month's plan.
 */
export async function spillTasks(actor: Actor, raw: unknown) {
  const input = SpillSchema.parse(raw);
  assertCan(actor, "task.spillover");
  const tasks = await db.task.findMany({
    where: { id: { in: input.taskIds }, deletedAt: null },
    include: TASK_INCLUDE,
  });
  if (tasks.length !== new Set(input.taskIds).size) throw notFound("Task");
  for (const t of tasks) {
    if (!canSeeTask(actor, resourceOf(t))) throw notFound("Task");
    if (t.cancelledAt) throw invalid(`${t.code} is cancelled.`);
    if (!(OPEN_STATUSES as readonly string[]).includes(t.status))
      throw invalid(`${t.code} is already ${t.status.toLowerCase()} — nothing to spill.`);
  }
  const plans = await db.deliverablePlan.findMany({
    where: { clientId: { in: [...new Set(tasks.map((t) => t.clientId))] } },
    include: { lines: { select: { id: true, typeCode: true, platform: true } } },
  });

  const moves = tasks.map((t) => {
    const oldDue = toDateKey(t.dueDate);
    const newDue = input.mode === "date" ? input.newDueDate! : addDays(oldDue, input.shiftDays!);
    const delta = daysBetween(oldDue, newDue);
    const newPublish = t.publishDate ? addDays(toDateKey(t.publishDate), delta) : null;
    const fromMonth = monthKey(t.originalDueDate ? toDateKey(t.originalDueDate) : oldDue);
    const toMonth = monthKey(newPublish ?? newDue);
    let lineId = t.deliverableLineId;
    let countsAgainst: "ORIGINAL" | "NEW" = "ORIGINAL";
    if (
      t.client.spilloverCountsAgainst === "NEW" &&
      t.deliverableLine &&
      t.deliverableLine.plan.month !== toMonth
    ) {
      const target = plans
        .find((p) => p.clientId === t.clientId && p.month === toMonth)
        ?.lines.find(
          (l) =>
            l.typeCode === t.deliverableLine!.typeCode &&
            l.platform === t.deliverableLine!.platform,
        );
      if (target) {
        lineId = target.id;
        countsAgainst = "NEW";
      }
    }
    return { t, oldDue, newDue, newPublish, fromMonth, lineId, countsAgainst };
  });
  const bad = moves.find((m) => m.newPublish && m.newPublish < m.newDue);
  if (bad)
    throw invalid(
      `${bad.t.code}: the publish date would land before the due date. Move it by date instead.`,
    );

  return db.$transaction(
    async (tx) => {
      for (const m of moves) {
        await tx.task.update({
          where: { id: m.t.id },
          data: {
            dueDate: fromDateKey(m.newDue),
            publishDate: m.newPublish ? fromDateKey(m.newPublish) : null,
            originalDueDate: m.t.originalDueDate ?? m.t.dueDate,
            spilloverCount: { increment: 1 },
            spilloverReason: input.reason,
            spilloverNote: input.note ?? null,
            spilledFromMonth: m.fromMonth,
            deliverableLineId: m.lineId,
            isOverdue: m.newDue < todayKey(),
            scheduledAt: null,
          },
        });
      }
      await logActivities(
        tx,
        actor,
        moves.map((m) => ({
          entityType: "task" as const,
          entityId: m.t.id,
          action: "task.spilled",
          note: input.note,
          data: {
            reason: input.reason,
            from: m.oldDue,
            to: m.newDue,
            publishTo: m.newPublish,
            countsAgainst: m.countsAgainst,
          },
        })),
      );
      await emitEvents(
        tx,
        actor,
        "task.spilled",
        moves.map((m) => ({
          taskId: m.t.id,
          reason: input.reason,
          fromMonth: m.fromMonth,
          newDueDate: m.newDue,
          countsAgainst: m.countsAgainst,
        })),
      );
      return { count: moves.length };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

/**
 * Calendar drag (PLAN §5.3): move a task within its month. Moving it into
 * another month is a spillover and must go through spillTasks with a reason.
 */
export async function rescheduleTask(actor: Actor, raw: unknown) {
  const input = RescheduleSchema.parse(raw);
  const t = await db.task.findFirst({
    where: { id: input.taskId, deletedAt: null },
    include: TASK_INCLUDE,
  });
  if (!t || !canSeeTask(actor, resourceOf(t))) throw notFound("Task");
  assertCan(actor, "task.edit", resourceOf(t));
  if (t.cancelledAt || !(OPEN_STATUSES as readonly string[]).includes(t.status))
    throw invalid("Only open tasks can be rescheduled.");
  const anchor = toDateKey(t.publishDate ?? t.dueDate);
  if (anchor === input.date) return { moved: false };
  if (monthKey(input.date) !== monthKey(anchor))
    throw new DomainError(
      "NEEDS_CONFIRMATION",
      "Moving into another month is a spillover. Pick a reason.",
      { spillover: true },
    );
  const delta = daysBetween(anchor, input.date);
  const due = addDays(toDateKey(t.dueDate), delta);
  const publish = t.publishDate ? input.date : null;
  await db.$transaction(async (tx) => {
    await tx.task.update({
      where: { id: t.id },
      data: {
        dueDate: fromDateKey(due),
        publishDate: publish ? fromDateKey(publish) : null,
        isOverdue: due < todayKey(),
        scheduledAt: null,
      },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: t.id,
      action: "task.rescheduled",
      data: { from: anchor, to: input.date, due },
    });
    await emitEvent(tx, actor, "task.rescheduled", { taskId: t.id, from: anchor, to: input.date });
  });
  return { moved: true, due, publish };
}

/**
 * Split a task in two (PLAN §6 "edit provisions"): the new task copies the
 * client, type, platform, plan line and brief, gets its own code, and the
 * original is untouched.
 */
export async function splitTask(actor: Actor, raw: unknown) {
  const input = SplitTaskSchema.parse(raw);
  const t = await db.task.findFirst({
    where: { id: input.taskId, deletedAt: null, cancelledAt: null },
    include: TASK_INCLUDE,
  });
  if (!t || !canSeeTask(actor, resourceOf(t))) throw notFound("Task");
  assertCan(actor, "task.create");
  if (!can(actor, "task.edit", resourceOf(t))) throw forbidden();
  if (t.requiresPublishing && !input.publishDate)
    throw invalid("Publish date is required.", { publishDate: "Publish date is required" });
  const assignee = await db.user.findFirst({
    where: { id: input.assigneeId, isActive: true, deletedAt: null },
    select: { id: true },
  });
  if (!assignee)
    throw invalid("That person isn't active.", { assigneeId: "Pick an active person" });
  const codeType = t.kind === "ADHOC" ? ADHOC_TYPE_CODE : t.typeCode;
  const yymm = parseTaskCode(t.code)!;
  const ym = `${yymm.yy}${yymm.mm}`;
  return db.$transaction(async (tx) => {
    const counter = await tx.taskCodeCounter.upsert({
      where: { clientId_yymm_typeCode: { clientId: t.clientId, yymm: ym, typeCode: codeType } },
      create: { clientId: t.clientId, yymm: ym, typeCode: codeType, last: 1 },
      update: { last: { increment: 1 } },
    });
    const seq = counter.last;
    const topic = input.topic ?? (t.topic ? `${t.topic} (part 2)` : "Part 2");
    const created = await tx.task.create({
      data: {
        code: formatTaskCode({ clientCode: t.client.code, yymm: ym, typeCode: codeType, seq }),
        clientId: t.clientId,
        kind: t.kind,
        deliverableLineId: t.deliverableLineId,
        title: formatTaskTitle({
          clientName: t.client.name,
          platform: t.platform,
          typeName: t.kind === "ADHOC" ? `Ad-hoc ${t.type.name}` : t.type.name,
          seq,
          topic,
        }),
        topic,
        typeCode: t.typeCode,
        platform: t.platform,
        priority: t.priority,
        assigneeId: assignee.id,
        dueDate: fromDateKey(input.dueDate),
        publishDate:
          t.requiresPublishing && input.publishDate ? fromDateKey(input.publishDate) : null,
        requiresPublishing: t.requiresPublishing,
        brief: `${t.brief}\n\n(Split from ${t.code}.)`,
        requestedBy: t.requestedBy,
        requestChannel: t.requestChannel,
        isBillable: t.isBillable,
        adhocReason: t.adhocReason,
        createdByType: actor.type,
        createdById: actor.id,
      },
      select: { id: true, code: true },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: created.id,
      action: "task.created",
      toStatus: "TODO",
      data: { code: created.code, splitFrom: t.code },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: t.id,
      action: "task.split",
      data: { newCode: created.code },
    });
    await emitEvent(tx, actor, "task.created", {
      taskId: created.id,
      code: created.code,
      clientId: t.clientId,
      kind: t.kind,
    });
    await emitEvent(tx, actor, "task.split", {
      taskId: t.id,
      newTaskId: created.id,
      newCode: created.code,
    });
    return created;
  });
}

/* ───────────────────────── daily detection (cron) ───────────────────────── */

/**
 * Daily job (PLAN §6 auto-detection):
 *  1. `isOverdue` = open and past its due date (cheap flag for lists/reports).
 *  2. Open regular tasks from a finished month get flagged "spilled over"
 *     (spilledFromMonth + originalDueDate) so they surface in the PM's
 *     spillover queue until someone moves them with a reason.
 */
export async function runDailySpilloverDetection(today = todayKey()) {
  const actor = systemActor("cron:spillover");
  const open = { deletedAt: null, cancelledAt: null, status: { in: [...OPEN_STATUSES] } };
  const [overdueOn, overdueOff] = await Promise.all([
    db.task.updateMany({
      where: { ...open, dueDate: { lt: fromDateKey(today) }, isOverdue: false },
      data: { isOverdue: true },
    }),
    db.task.updateMany({
      where: {
        isOverdue: true,
        OR: [
          { dueDate: { gte: fromDateKey(today) } },
          { status: { notIn: [...OPEN_STATUSES] } },
          { cancelledAt: { not: null } },
        ],
      },
      data: { isOverdue: false },
    }),
  ]);
  const monthStart = fromDateKey(`${monthKey(today)}-01`);
  const toFlag = await db.task.findMany({
    where: { ...open, kind: "REGULAR", dueDate: { lt: monthStart }, spilledFromMonth: null },
    select: { id: true, dueDate: true, originalDueDate: true },
  });
  if (toFlag.length) {
    await db.$transaction(async (tx) => {
      for (const t of toFlag)
        await tx.task.update({
          where: { id: t.id },
          data: {
            spilledFromMonth: monthKey(toDateKey(t.dueDate)),
            originalDueDate: t.originalDueDate ?? t.dueDate,
          },
        });
      await logActivities(
        tx,
        actor,
        toFlag.map((t) => ({
          entityType: "task" as const,
          entityId: t.id,
          action: "task.flagged_spilled",
          data: { month: monthKey(toDateKey(t.dueDate)) },
        })),
      );
      await emitEvents(
        tx,
        actor,
        "task.flagged_spilled",
        toFlag.map((t) => ({ taskId: t.id, month: monthKey(toDateKey(t.dueDate)) })),
      );
    });
  }
  return {
    overdueFlagged: overdueOn.count,
    overdueCleared: overdueOff.count,
    spilledFlagged: toFlag.length,
  };
}
