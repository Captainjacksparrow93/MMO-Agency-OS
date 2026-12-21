import "server-only";
import { db, type Tx } from "@/server/db";
import { assertCan, can } from "@/server/auth/permissions";
import { emitEvent, emitEvents } from "@/server/events/emit";
import {
  AdhocTaskSchema,
  AssignTaskSchema,
  CancelTaskSchema,
  CollaboratorsSchema,
  CommentSchema,
  CreateTasksSchema,
  FileLinkSchema,
  RemoveFileSchema,
  TaskRowSchema,
  TickChecklistSchema,
  TransitionTaskSchema,
  UpdateTaskSchema,
  type TaskRowInput,
} from "@/lib/schemas/task";
import { fieldErrors } from "@/lib/schemas/common";
import { fromDateKey, istLocalToDate, toDateKey, yymm } from "@/lib/date";
import type { Prisma } from "@/generated/prisma/client";
import { logActivities, logActivity } from "../activity";
import { actorRef, type Actor } from "../actor";
import { DomainError, forbidden, invalid, notFound } from "../errors";
import { getHolidays } from "../settings";
import { CLIENT_ITEM_ORDER_OFFSET, sopApplies } from "../sop/match";
import { ADHOC_TYPE_CODE, formatTaskTitle, parseTaskCode } from "./codes";
import { extractMentions } from "./mentions";
import { rowFieldErrors } from "./rows";
import { OPEN_STATUSES } from "./status";
import { checkTransition, OTHER_FAILURE, type TaskSnapshot } from "./transitions";
import { taskWarnings, type WarningRow } from "./warnings";

/* ───────────────────────── helpers ───────────────────────── */

async function loadTaskForActor(actor: Actor, taskId: string) {
  const task = await db.task.findFirst({
    where: { id: taskId, deletedAt: null },
    include: { collaborators: { select: { userId: true } }, client: true, type: true },
  });
  if (!task) throw notFound("Task");
  const collaboratorIds = task.collaborators.map((c) => c.userId);
  if (!canSeeTask(actor, { assigneeId: task.assigneeId, collaboratorIds })) throw notFound("Task");
  return { ...task, collaboratorIds };
}

export function canSeeTask(
  actor: Actor,
  t: { assigneeId: string | null; collaboratorIds: string[] },
) {
  if (!can(actor, "task.view")) return false;
  if (actor.type !== "USER" || can(actor, "task.viewAll")) return true;
  return t.assigneeId === actor.id || t.collaboratorIds.includes(actor.id);
}

const resourceOf = (t: {
  assigneeId: string | null;
  collaboratorIds: string[];
  client?: { executionPmId: string | null; commsPmId: string | null };
}) => ({
  assigneeId: t.assigneeId,
  collaboratorIds: t.collaboratorIds,
  executionPmId: t.client?.executionPmId,
  commsPmId: t.client?.commsPmId,
});

/** Validate rows against types/people and collect soft warnings. */
async function prepareRows(clientId: string, rawRows: unknown[], extra: { adhoc?: boolean } = {}) {
  const [types, users] = await Promise.all([
    db.taskType.findMany({ where: { isActive: true } }),
    db.user.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true, dailyTaskLimit: true },
    }),
  ]);

  const rowErrors: Record<number, Record<string, string>> = {};
  const rows: TaskRowInput[] = [];
  rawRows.forEach((raw, i) => {
    const parsed = TaskRowSchema.safeParse(raw);
    const r = raw as Record<string, unknown>;
    const base = {
      typeCode: String(r?.typeCode ?? "").toUpperCase(),
      platform: (r?.platform as string) || null,
      topic: String(r?.topic ?? ""),
      assigneeId: String(r?.assigneeId ?? ""),
      dueDate: String(r?.dueDate ?? ""),
      publishDate: String(r?.publishDate ?? ""),
      priority: (r?.priority as TaskRowInput["priority"]) ?? "MEDIUM",
      requiresPublishing: r?.requiresPublishing === true || r?.requiresPublishing === "on",
      brief: String(r?.brief ?? ""),
    };
    const type = types.find((t) => t.code === base.typeCode);
    const errs: Record<string, string> = { ...rowFieldErrors(base, type) };
    if (!parsed.success)
      for (const [k, v] of Object.entries(fieldErrors(parsed.error))) errs[k] ??= v;
    if (base.assigneeId && !users.some((u) => u.id === base.assigneeId))
      errs.assigneeId = "This person isn't active";
    if (Object.keys(errs).length) rowErrors[i] = errs;
    else if (parsed.success) rows.push(parsed.data);
  });

  if (Object.keys(rowErrors).length) {
    const n = Object.keys(rowErrors).length;
    throw new DomainError(
      "VALIDATION",
      extra.adhoc
        ? "Fill in the required fields."
        : `${n} row${n === 1 ? " needs" : "s need"} fixing before saving.`,
      { rowErrors, fieldErrors: extra.adhoc ? rowErrors[0] : undefined },
    );
  }

  // Soft warnings (holiday/weekend, publish<due, duplicate, workload).
  const dues = [...new Set(rows.map((r) => r.dueDate))].map(fromDateKey);
  const publishes = [...new Set(rows.map((r) => r.publishDate).filter(Boolean) as string[])].map(
    fromDateKey,
  );
  const assignees = [...new Set(rows.map((r) => r.assigneeId))];
  const [holidays, existing, load] = await Promise.all([
    getHolidays(),
    publishes.length
      ? db.task.findMany({
          where: { clientId, deletedAt: null, cancelledAt: null, publishDate: { in: publishes } },
          select: { code: true, clientId: true, typeCode: true, publishDate: true },
        })
      : Promise.resolve([]),
    db.task.groupBy({
      by: ["assigneeId", "dueDate"],
      where: {
        deletedAt: null,
        cancelledAt: null,
        assigneeId: { in: assignees },
        dueDate: { in: dues },
        status: { in: [...OPEN_STATUSES] },
      },
      _count: { _all: true },
    }),
  ]);
  const warnRows: WarningRow[] = rows.map((r) => ({
    clientId,
    typeCode: r.typeCode,
    assigneeId: r.assigneeId,
    dueDate: r.dueDate,
    publishDate: r.requiresPublishing ? (r.publishDate ?? null) : null,
  }));
  const warnings = taskWarnings(warnRows, {
    holidays,
    users,
    existing: existing.map((e) => ({
      code: e.code,
      clientId: e.clientId,
      typeCode: e.typeCode,
      publishDate: e.publishDate ? toDateKey(e.publishDate) : null,
    })),
    loadByAssigneeDay: Object.fromEntries(
      load.map((l) => [`${l.assigneeId}|${toDateKey(l.dueDate)}`, l._count._all]),
    ),
  });
  return { rows, types, warnings };
}

/**
 * Reserve sequence numbers for many tasks at once: one atomic increment per
 * client+month+type group, then hand out the reserved range in row order.
 */
async function reserveSeqs(tx: Tx, clientId: string, keys: { yymm: string; typeCode: string }[]) {
  const groups = new Map<string, number>();
  for (const k of keys)
    groups.set(`${k.yymm}|${k.typeCode}`, (groups.get(`${k.yymm}|${k.typeCode}`) ?? 0) + 1);
  const next = new Map<string, number>();
  for (const [g, n] of groups) {
    const [ym, typeCode] = g.split("|") as [string, string];
    const c = await tx.taskCodeCounter.upsert({
      where: { clientId_yymm_typeCode: { clientId, yymm: ym, typeCode } },
      create: { clientId, yymm: ym, typeCode, last: n },
      update: { last: { increment: n } },
    });
    next.set(g, c.last - n + 1);
  }
  return keys.map((k) => {
    const g = `${k.yymm}|${k.typeCode}`;
    const seq = next.get(g)!;
    next.set(g, seq + 1);
    return seq;
  });
}

/** Month of a task code: the publish month when it's published, else the due month. */
const codeMonth = (r: { requiresPublishing: boolean; publishDate?: string; dueDate: string }) =>
  yymm(r.requiresPublishing && r.publishDate ? r.publishDate : r.dueDate);

/* ───────────────────────── create ───────────────────────── */

/** Bulk create regular tasks for one client in one transaction (PLAN §7.4). */
export async function createTasks(actor: Actor, raw: unknown) {
  assertCan(actor, "task.create");
  const input = CreateTasksSchema.parse(raw);
  const client = await db.client.findFirst({ where: { id: input.clientId, deletedAt: null } });
  if (!client) throw notFound("Client");

  const { rows, types, warnings } = await prepareRows(client.id, input.rows);
  const lineIds = [...new Set(rows.map((r) => r.deliverableLineId).filter(Boolean) as string[])];
  if (lineIds.length) {
    const lines = await db.deliverableLine.count({
      where: { id: { in: lineIds }, plan: { clientId: client.id } },
    });
    if (lines !== lineIds.length)
      throw invalid("A row points at another client's plan. Regenerate the rows.");
  }
  if (warnings.length && !input.confirmWarnings)
    throw new DomainError("NEEDS_CONFIRMATION", "Please review these warnings.", { warnings });

  return db.$transaction(
    async (tx) => {
      const keys = rows.map((r) => ({ yymm: codeMonth(r), typeCode: r.typeCode }));
      const seqs = await reserveSeqs(tx, client.id, keys);
      const created = await tx.task.createManyAndReturn({
        data: rows.map((r, i) => {
          const type = types.find((t) => t.code === r.typeCode)!;
          const seq = seqs[i]!;
          return {
            code: `${client.code}-${keys[i]!.yymm}-${r.typeCode}-${String(seq).padStart(2, "0")}`,
            clientId: client.id,
            kind: "REGULAR" as const,
            title: formatTaskTitle({
              clientName: client.name,
              platform: r.platform ?? null,
              typeName: type.name,
              seq,
              topic: r.topic,
            }),
            topic: r.topic ?? null,
            typeCode: r.typeCode,
            platform: r.platform ?? null,
            priority: r.priority,
            assigneeId: r.assigneeId,
            dueDate: fromDateKey(r.dueDate),
            dueTime: r.dueTime ?? null,
            publishDate: r.requiresPublishing && r.publishDate ? fromDateKey(r.publishDate) : null,
            requiresPublishing: r.requiresPublishing,
            brief: r.brief,
            deliverableLineId: r.deliverableLineId ?? null,
            createdByType: actor.type,
            createdById: actor.id,
          };
        }),
        select: { id: true, code: true },
      });
      await logActivities(
        tx,
        actor,
        created.map((t) => ({
          entityType: "task" as const,
          entityId: t.id,
          action: "task.created",
          toStatus: "TODO" as const,
          data: { code: t.code, warningsAcknowledged: warnings.length },
        })),
      );
      await emitEvents(
        tx,
        actor,
        "task.created",
        created.map((t) => ({
          taskId: t.id,
          code: t.code,
          clientId: client.id,
          kind: "REGULAR" as const,
        })),
      );
      return { count: created.length, codes: created.map((t) => t.code) };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

/** One-off request outside the plan (PLAN §3.1). Code uses AH: BIO-2601-AH-01. */
export async function createAdhocTask(actor: Actor, raw: unknown) {
  assertCan(actor, "task.create");
  const input = AdhocTaskSchema.safeParse(raw);
  const r = raw as Record<string, unknown>;
  const clientId = String(r?.clientId ?? "");
  const client = clientId
    ? await db.client.findFirst({ where: { id: clientId, deletedAt: null } })
    : null;

  // Collect row-level + ad-hoc-specific errors together so the form shows all of them.
  let rowErrs: Record<string, string> = {};
  let prepared: Awaited<ReturnType<typeof prepareRows>> | null = null;
  try {
    prepared = await prepareRows(client?.id ?? "", [raw], { adhoc: true });
  } catch (e) {
    if (!(e instanceof DomainError) || e.code !== "VALIDATION") throw e;
    rowErrs =
      (e.details as { rowErrors: Record<number, Record<string, string>> }).rowErrors[0] ?? {};
  }
  const fe = { ...rowErrs, ...(input.success ? {} : fieldErrors(input.error)) };
  if (!client) fe.clientId = "Pick a client";
  if (Object.keys(fe).length || !input.success || !prepared || !client)
    throw invalid("Fill in the required fields.", fe);

  const data = input.data;
  const { types, warnings } = prepared;
  if (warnings.length && !data.confirmWarnings)
    throw new DomainError("NEEDS_CONFIRMATION", "Please review these warnings.", { warnings });

  return db.$transaction(async (tx) => {
    const ym = codeMonth(data);
    const [seq] = await reserveSeqs(tx, client.id, [{ yymm: ym, typeCode: ADHOC_TYPE_CODE }]);
    const typeName = types.find((t) => t.code === data.typeCode)?.name ?? "Ad-hoc";
    const task = await tx.task.create({
      data: {
        code: `${client.code}-${ym}-${ADHOC_TYPE_CODE}-${String(seq).padStart(2, "0")}`,
        clientId: client.id,
        kind: "ADHOC",
        title: formatTaskTitle({
          clientName: client.name,
          platform: data.platform ?? null,
          typeName: `Ad-hoc ${typeName}`,
          seq: seq!,
          topic: data.topic,
        }),
        topic: data.topic ?? null,
        typeCode: data.typeCode,
        platform: data.platform ?? null,
        priority: data.priority,
        assigneeId: data.assigneeId,
        dueDate: fromDateKey(data.dueDate),
        dueTime: data.dueTime ?? null,
        publishDate:
          data.requiresPublishing && data.publishDate ? fromDateKey(data.publishDate) : null,
        requiresPublishing: data.requiresPublishing,
        brief: data.brief,
        requestedBy: data.requestedBy,
        requestChannel: data.requestChannel,
        isBillable: data.isBillable,
        estimatedHours: data.estimatedHours ?? null,
        adhocReason: data.adhocReason,
        createdByType: actor.type,
        createdById: actor.id,
      },
      select: { id: true, code: true },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "task.created",
      toStatus: "TODO",
      data: { code: task.code, kind: "ADHOC" },
    });
    await emitEvent(tx, actor, "task.created", {
      taskId: task.id,
      code: task.code,
      clientId: client.id,
      kind: "ADHOC",
    });
    return task;
  });
}

/* ───────────────────────── edit / assign ───────────────────────── */

const WORK_FIELDS = new Set(["caption", "hashtags"]);

export async function updateTask(actor: Actor, raw: unknown) {
  const input = UpdateTaskSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  if (task.cancelledAt) throw invalid("This task is cancelled.");

  const patch: Prisma.TaskUncheckedUpdateInput = {};
  const fields: string[] = [];
  const set = <K extends keyof typeof input>(k: K, value: unknown, current: unknown) => {
    if (input[k] === undefined) return;
    if (JSON.stringify(value ?? null) === JSON.stringify(current ?? null)) return;
    (patch as Record<string, unknown>)[k] = value;
    fields.push(k);
  };
  set("topic", input.topic ?? null, task.topic);
  set("platform", input.platform ?? null, task.platform);
  set("priority", input.priority, task.priority);
  set("dueDate", input.dueDate && fromDateKey(input.dueDate), task.dueDate);
  set("dueTime", input.dueTime ?? null, task.dueTime);
  set("requiresPublishing", input.requiresPublishing, task.requiresPublishing);
  set("publishDate", input.publishDate ? fromDateKey(input.publishDate) : null, task.publishDate);
  set("brief", input.brief, task.brief);
  set("caption", input.caption ?? null, task.caption);
  set("hashtags", input.hashtags ?? null, task.hashtags);
  if (!fields.length) return { changed: [] as string[] };

  const pmFields = fields.filter((f) => !WORK_FIELDS.has(f));
  if (pmFields.length) assertCan(actor, "task.edit", resourceOf(task));
  else if (!can(actor, "task.edit", resourceOf(task)))
    assertCan(actor, "task.work", resourceOf(task));

  const requiresPublishing =
    (patch.requiresPublishing as boolean | undefined) ?? task.requiresPublishing;
  const publishDate =
    "publishDate" in patch ? (patch.publishDate as Date | null) : task.publishDate;
  if (requiresPublishing && !publishDate)
    throw invalid("Publish date is required.", { publishDate: "Publish date is required" });
  if (!requiresPublishing && publishDate) patch.publishDate = null;
  if (task.type.isSocial && "platform" in patch && !patch.platform)
    throw invalid("Platform is required for this type.", { platform: "Platform is required" });

  // Keep the auto title in sync. The code never changes.
  if (fields.includes("topic") || fields.includes("platform")) {
    const seq = parseTaskCode(task.code)?.seq ?? 1;
    patch.title = formatTaskTitle({
      clientName: task.client.name,
      platform: ("platform" in patch ? patch.platform : task.platform) as TaskRowInput["platform"],
      typeName: task.kind === "ADHOC" ? `Ad-hoc ${task.type.name}` : task.type.name,
      seq,
      topic: ("topic" in patch ? patch.topic : task.topic) as string | null,
    });
  }

  await db.$transaction(async (tx) => {
    await tx.task.update({ where: { id: task.id }, data: patch });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "task.updated",
      data: { fields },
    });
    await emitEvent(tx, actor, "task.updated", { taskId: task.id, fields });
  });
  return { changed: fields };
}

export async function assignTask(actor: Actor, raw: unknown) {
  const input = AssignTaskSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  assertCan(actor, "task.assign", resourceOf(task));
  if (task.assigneeId === input.assigneeId) return;
  const user = await db.user.findFirst({
    where: { id: input.assigneeId, isActive: true, deletedAt: null },
  });
  if (!user) throw invalid("That person isn't active.");
  await db.$transaction(async (tx) => {
    await tx.task.update({ where: { id: task.id }, data: { assigneeId: user.id } });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "task.assigned",
      data: { from: task.assigneeId, to: user.id, toName: user.name },
    });
    await emitEvent(tx, actor, "task.assigned", {
      taskId: task.id,
      assigneeId: user.id,
      previousAssigneeId: task.assigneeId,
    });
  });
}

export async function setCollaborators(actor: Actor, raw: unknown) {
  const input = CollaboratorsSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  assertCan(actor, "task.assign", resourceOf(task));
  const ids = [...new Set(input.userIds)].filter((id) => id !== task.assigneeId);
  const valid = await db.user.findMany({
    where: { id: { in: ids }, isActive: true, deletedAt: null },
    select: { id: true },
  });
  const userIds = valid.map((u) => u.id);
  await db.$transaction(async (tx) => {
    await tx.taskCollaborator.deleteMany({ where: { taskId: task.id } });
    if (userIds.length)
      await tx.taskCollaborator.createMany({
        data: userIds.map((userId) => ({ taskId: task.id, userId })),
      });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "task.collaborators_changed",
      data: { userIds },
    });
    await emitEvent(tx, actor, "task.collaborators_changed", { taskId: task.id, userIds });
  });
}

/** Soft delete: the task leaves the pipeline but stays in history (PLAN §8.11). */
export async function cancelTask(actor: Actor, raw: unknown) {
  const input = CancelTaskSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  assertCan(actor, "task.delete", resourceOf(task));
  if (task.cancelledAt) return;
  await db.$transaction(async (tx) => {
    await tx.task.update({
      where: { id: task.id },
      data: { cancelledAt: new Date(), cancelReason: input.reason },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "task.cancelled",
      note: input.reason,
    });
    await emitEvent(tx, actor, "task.cancelled", { taskId: task.id, reason: input.reason });
  });
}

/* ───────────────────────── state machine ───────────────────────── */

/** Snapshot the matching Standard SOP + Client Instruction items onto the task (PLAN §4.3). */
async function buildChecklist(
  tx: Tx,
  task: { id: string; clientId: string; typeCode: string; platform: TaskRowInput["platform"] },
) {
  const existing = await tx.taskChecklistItem.count({ where: { taskId: task.id } });
  if (existing) return 0;
  const sops = await tx.sop.findMany({
    where: {
      isActive: true,
      deletedAt: null,
      OR: [{ kind: "STANDARD" }, { kind: "CLIENT", clientId: task.clientId }],
    },
    include: { items: { where: { isActive: true }, orderBy: { order: "asc" } } },
  });
  const rows = sops
    .filter((s) =>
      sopApplies(s, {
        clientId: task.clientId,
        typeCode: task.typeCode,
        platform: task.platform ?? null,
      }),
    )
    .flatMap((s) =>
      s.items.map((it) => ({
        taskId: task.id,
        sopItemId: it.id,
        sopKind: s.kind,
        textSnapshot: it.text,
        sopVersion: s.version,
        isRequired: it.isRequired,
        phase: it.phase,
        order: (s.kind === "CLIENT" ? CLIENT_ITEM_ORDER_OFFSET : 0) + it.order,
        helpUrl: it.helpUrl,
      })),
    );
  if (rows.length) await tx.taskChecklistItem.createMany({ data: rows });
  await tx.task.update({ where: { id: task.id }, data: { sopOutdated: false } });
  return rows.length;
}

export async function getTaskSnapshot(taskId: string): Promise<TaskSnapshot & { id: string }> {
  const t = await db.task.findUniqueOrThrow({
    where: { id: taskId },
    include: { collaborators: { select: { userId: true } } },
  });
  const items = await db.taskChecklistItem.findMany({
    where: { taskId },
    select: { phase: true, isRequired: true, checkedAt: true, skippedReason: true },
  });
  // Required items must be ticked; optional ones ticked or skipped with a reason.
  const remaining = items.filter(
    (i) => i.phase === "SUBMIT" && !i.checkedAt && (i.isRequired || !i.skippedReason),
  ).length;
  const reviewRemaining = items.filter(
    (i) => i.phase === "REVIEW" && i.isRequired && !i.checkedAt,
  ).length;
  return {
    id: t.id,
    status: t.status,
    reviewStage: t.reviewStage,
    requiresPublishing: t.requiresPublishing,
    assigneeId: t.assigneeId,
    collaboratorIds: t.collaborators.map((c) => c.userId),
    statusBeforeHold: t.statusBeforeHold,
    requiredChecklistRemaining: remaining,
    requiredReviewRemaining: reviewRemaining,
    hasChecklist: items.length > 0,
    sentToClient: !!t.sentToClientAt,
    cancelled: !!t.cancelledAt,
  };
}

/**
 * THE way a task changes status. UI buttons, REST, cron and agents all call
 * this. The state machine decides; this function persists, logs and emits.
 */
export async function transitionTask(actor: Actor, raw: unknown) {
  const input = TransitionTaskSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  const snap = await getTaskSnapshot(task.id);
  if (input.expectedStatus && input.expectedStatus !== snap.status)
    throw new DomainError(
      "CONFLICT",
      "Someone else just moved this task. Refresh to see the latest.",
    );

  const scheduledAt = input.scheduledAt ? istLocalToDate(input.scheduledAt) : null;
  const check = checkTransition(actor, snap, input.transition, {
    note: input.note,
    publishedUrl: input.publishedUrl,
    scheduledAt: input.scheduledAt ? (scheduledAt ?? "invalid") : null,
    failedItemIds: input.failedItemIds,
  });
  if (!check.ok) {
    if (check.code === "FORBIDDEN") throw forbidden(check.reasons[0]);
    throw new DomainError(check.code, check.reasons.join(" · "), { reasons: check.reasons });
  }
  const { def, to } = check;

  const patch: Prisma.TaskUncheckedUpdateManyInput = { status: to };
  if (def.setReviewStage !== undefined) patch.reviewStage = def.setReviewStage;
  if (def.setRevisionSource) {
    patch.revisionSource = def.setRevisionSource;
    patch.revisionCount = { increment: 1 };
  }
  if (to === "IN_REVIEW" && def.id !== "approve_internal") patch.revisionSource = null;
  if (def.id === "hold") {
    patch.statusBeforeHold = snap.status;
    patch.onHoldReason = input.note;
  }
  if (def.id === "release_hold") {
    patch.statusBeforeHold = null;
    patch.onHoldReason = null;
  }
  if (def.id === "send_to_client") patch.sentToClientAt = new Date();
  // Leaving client review (approved / client feedback / hold) ends the wait.
  if (snap.reviewStage === "CLIENT" && def.id !== "send_to_client") patch.sentToClientAt = null;
  if (def.id === "schedule") patch.scheduledAt = scheduledAt;

  // Failed checklist items picked by the reviewer (validated against this task).
  const failedIds = def.id === "request_revision_internal" ? (input.failedItemIds ?? []) : [];
  const failedRows = failedIds.length
    ? await db.taskChecklistItem.findMany({
        where: { taskId: task.id, id: { in: failedIds.filter((id) => id !== OTHER_FAILURE) } },
      })
    : [];
  if (failedIds.some((id) => id !== OTHER_FAILURE && !failedRows.some((r) => r.id === id)))
    throw invalid("A failed item doesn't belong to this task. Refresh and try again.");
  if (def.id === "publish") patch.publishedUrl = input.publishedUrl!.trim();

  return db.$transaction(async (tx) => {
    // Optimistic concurrency: only move from the status we checked against.
    const res = await tx.task.updateMany({
      where: {
        id: task.id,
        status: snap.status,
        reviewStage: snap.reviewStage,
        cancelledAt: null,
        ...(def.id === "send_to_client" ? { sentToClientAt: null } : {}),
      },
      data: patch,
    });
    if (res.count === 0)
      throw new DomainError(
        "CONFLICT",
        "Someone else just moved this task. Refresh to see the latest.",
      );

    let checklistBuilt = 0;
    if (def.id === "start" || def.id === "resume_revision")
      checklistBuilt = await buildChecklist(tx, task);

    let failureIds: string[] = [];
    if (def.id === "request_revision_internal" || def.id === "request_revision_client") {
      // The reviewer re-checks everything next round.
      await tx.taskChecklistItem.updateMany({
        where: { taskId: task.id, phase: "REVIEW" },
        data: { checkedAt: null, checkedById: null },
      });
    }
    if (failedIds.length) {
      const reviewer = actorRef(actor);
      const created = await tx.checklistFailure.createManyAndReturn({
        data: [
          ...failedRows.map((r) => ({
            taskId: task.id,
            checklistItemId: r.id,
            sopItemId: r.sopItemId,
            sopKind: r.sopKind,
            text: r.textSnapshot,
            note: input.note,
            reviewerType: reviewer.actorType,
            reviewerId: reviewer.actorId,
          })),
          ...(failedIds.includes(OTHER_FAILURE)
            ? [
                {
                  taskId: task.id,
                  text: "Not on the checklist",
                  note: input.note,
                  reviewerType: reviewer.actorType,
                  reviewerId: reviewer.actorId,
                },
              ]
            : []),
        ],
        select: { id: true },
      });
      failureIds = created.map((c) => c.id);
      if (failedRows.length) {
        await tx.taskChecklistItem.updateMany({
          where: { id: { in: failedRows.map((r) => r.id) } },
          data: { failedInReview: true, failCount: { increment: 1 } },
        });
        // Failed assignee items must be ticked again before resubmitting.
        await tx.taskChecklistItem.updateMany({
          where: { id: { in: failedRows.filter((r) => r.phase === "SUBMIT").map((r) => r.id) } },
          data: { checkedAt: null, checkedById: null },
        });
      }
      await emitEvent(tx, actor, "checklist.items_failed", { taskId: task.id, failureIds });
    }
    if (def.id === "approve_internal")
      await tx.taskChecklistItem.updateMany({
        where: { taskId: task.id, failedInReview: true },
        data: { failedInReview: false },
      });

    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "task.status_changed",
      fromStatus: snap.status,
      toStatus: to,
      note: input.note,
      data: {
        transition: def.id,
        reviewStage: (patch.reviewStage as string | null | undefined) ?? undefined,
        revisionSource: def.setRevisionSource,
        publishedUrl: def.id === "publish" ? input.publishedUrl : undefined,
        scheduledAt: scheduledAt?.toISOString(),
        checklistBuilt: checklistBuilt || undefined,
        failedItems: failedIds.length
          ? [
              ...failedRows.map((r) => r.textSnapshot),
              ...(failedIds.includes(OTHER_FAILURE) ? ["Not on the checklist"] : []),
            ]
          : undefined,
      },
    });
    await emitEvent(tx, actor, "task.status_changed", { taskId: task.id, from: snap.status, to });
    if (to === "IN_REVIEW" && def.id !== "send_to_client")
      await emitEvent(tx, actor, "task.submitted", {
        taskId: task.id,
        reviewStage: def.setReviewStage === "CLIENT" ? "CLIENT" : "INTERNAL",
      });
    return { from: snap.status, to, label: def.label };
  });
}

/* ───────────────────────── checklist ───────────────────────── */

export async function tickChecklistItem(actor: Actor, raw: unknown) {
  const input = TickChecklistSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  const item = await db.taskChecklistItem.findFirst({
    where: { id: input.itemId, taskId: task.id },
  });
  if (!item) throw notFound("Checklist item");
  if (item.phase === "REVIEW") {
    assertCan(actor, "task.reviewInternal", resourceOf(task));
    if (task.status !== "IN_REVIEW" || task.reviewStage !== "INTERNAL")
      throw invalid("The reviewer checklist is used during internal review.");
  } else {
    assertCan(actor, "task.work", resourceOf(task));
    if (!["IN_PROGRESS", "REVISION"].includes(task.status))
      throw invalid("Start the task before ticking its checklist.");
  }
  await db.$transaction(async (tx) => {
    await tx.taskChecklistItem.update({
      where: { id: item.id },
      data: input.checked
        ? {
            checkedAt: new Date(),
            checkedById: actor.type === "USER" ? actor.id : null,
            skippedReason: null,
          }
        : { checkedAt: null, checkedById: null, skippedReason: null },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: input.checked ? "checklist.ticked" : "checklist.unticked",
      data: { itemId: item.id, text: item.textSnapshot },
    });
    await emitEvent(tx, actor, "checklist.item_ticked", {
      taskId: task.id,
      itemId: item.id,
      checked: input.checked,
    });
  });
}

/* ───────────────────────── comments & files ───────────────────────── */

export async function addComment(actor: Actor, raw: unknown) {
  const input = CommentSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  assertCan(actor, "task.comment", resourceOf(task));
  if (actor.type === "SYSTEM") throw forbidden();
  const users = await db.user.findMany({
    where: { isActive: true, deletedAt: null },
    select: { id: true, name: true },
  });
  const mentions = extractMentions(input.body, users);
  return db.$transaction(async (tx) => {
    const c = await tx.comment.create({
      data: {
        taskId: task.id,
        authorType: actor.type,
        authorId: actor.id,
        body: input.body,
        mentions,
      },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "comment.created",
      data: { commentId: c.id, mentions },
    });
    await emitEvent(tx, actor, "comment.created", { taskId: task.id, commentId: c.id, mentions });
    return { id: c.id, mentions };
  });
}

export async function addFileLink(actor: Actor, raw: unknown) {
  const input = FileLinkSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  assertCan(actor, "task.attach", resourceOf(task));
  return db.$transaction(async (tx) => {
    const f = await tx.taskFile.create({
      data: {
        taskId: task.id,
        url: input.url,
        label: input.label ?? null,
        uploadedById: actor.type === "USER" ? actor.id : null,
      },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "file.added",
      data: { fileId: f.id, url: f.url },
    });
    await emitEvent(tx, actor, "task.file_added", { taskId: task.id, fileId: f.id });
    return { id: f.id };
  });
}

export async function removeFile(actor: Actor, raw: unknown) {
  const input = RemoveFileSchema.parse(raw);
  const task = await loadTaskForActor(actor, input.taskId);
  assertCan(actor, "task.attach", resourceOf(task));
  const file = await db.taskFile.findFirst({
    where: { id: input.fileId, taskId: task.id, deletedAt: null },
  });
  if (!file) throw notFound("File");
  await db.$transaction(async (tx) => {
    await tx.taskFile.update({ where: { id: file.id }, data: { deletedAt: new Date() } });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "file.removed",
      data: { fileId: file.id, url: file.url },
    });
  });
}
