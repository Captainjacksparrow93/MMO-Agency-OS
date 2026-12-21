import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Platform } from "@/generated/prisma/enums";
import { db, type DbOrTx, type Tx } from "@/server/db";
import { assertCan, can } from "@/server/auth/permissions";
import { emitEvent } from "@/server/events/emit";
import { PullLatestSchema, SaveSopSchema, SkipItemSchema } from "@/lib/schemas/sop";
import { logActivity } from "../activity";
import type { Actor } from "../actor";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { canSeeTask } from "../task/service";
import {
  checklistDiff,
  diffIsEmpty,
  type ChecklistDiff,
  type LatestSop,
  type SopSnapshot,
} from "./diff";
import { CLIENT_ITEM_ORDER_OFFSET, sopApplies } from "./match";

/** Statuses whose checklist can still change (TODO has none yet; done work is frozen). */
const LIVE_CHECKLIST_STATUSES = ["IN_PROGRESS", "REVISION", "IN_REVIEW", "ON_HOLD"] as const;

const manageAction = (kind: "STANDARD" | "CLIENT") =>
  kind === "STANDARD" ? ("sop.manageStandard" as const) : ("sop.manageClient" as const);

function snapshotOf(sop: {
  title: string;
  kind: "STANDARD" | "CLIENT";
  clientId: string | null;
  taskTypes: string[];
  platforms: Platform[];
  isActive: boolean;
  items: {
    id: string;
    text: string;
    isRequired: boolean;
    phase: "SUBMIT" | "REVIEW";
    order: number;
    helpUrl: string | null;
    isActive: boolean;
  }[];
}): SopSnapshot {
  return {
    title: sop.title,
    kind: sop.kind,
    clientId: sop.clientId,
    taskTypes: sop.taskTypes,
    platforms: sop.platforms,
    isActive: sop.isActive,
    items: sop.items
      .filter((i) => i.isActive)
      .sort((a, b) => a.order - b.order)
      .map(({ id, text, isRequired, phase, order, helpUrl }) => ({
        id,
        text,
        isRequired,
        phase,
        order,
        helpUrl,
      })),
  };
}

/* ───────────────────────── save (create / new version) ───────────────────────── */

/**
 * Create an SOP or save a new version of it (PLAN §4.4). Every save that
 * changes something bumps `version`, writes a SopVersion snapshot with who
 * changed it, and flags open tasks whose snapshotted checklist is now behind.
 */
export async function saveSop(actor: Actor, raw: unknown) {
  const input = SaveSopSchema.parse(raw);
  const existing = input.sopId
    ? await db.sop.findFirst({
        where: { id: input.sopId, deletedAt: null },
        include: { items: true },
      })
    : null;
  if (input.sopId && !existing) throw notFound("SOP");
  const kind = existing?.kind ?? input.kind;
  const clientId = existing
    ? existing.clientId
    : kind === "CLIENT"
      ? (input.clientId ?? null)
      : null;
  assertCan(actor, manageAction(kind));

  if (kind === "CLIENT") {
    const client = await db.client.findFirst({
      where: { id: clientId ?? "", deletedAt: null },
      select: { id: true },
    });
    if (!client) throw invalid("Pick a client.", { clientId: "Pick a client" });
  }
  const types = await db.taskType.findMany({ select: { code: true } });
  const badType = input.taskTypes.find((t) => !types.some((x) => x.code === t));
  if (badType) throw invalid(`Unknown task type ${badType}.`);
  if (existing) {
    const foreign = input.items.find((i) => i.id && !existing.items.some((e) => e.id === i.id));
    if (foreign) throw invalid("An item doesn't belong to this SOP. Reload and try again.");
  }

  const nextItems = input.items.map((i, order) => ({ ...i, order, helpUrl: i.helpUrl ?? null }));
  const draft: SopSnapshot = {
    title: input.title,
    kind,
    clientId,
    taskTypes: [...new Set(input.taskTypes)],
    platforms: [...new Set(input.platforms)],
    isActive: input.isActive,
    items: nextItems.map((i) => ({
      id: i.id ?? `new:${i.order}`,
      text: i.text,
      isRequired: i.isRequired,
      phase: i.phase,
      order: i.order,
      helpUrl: i.helpUrl,
    })),
  };
  if (existing && JSON.stringify(snapshotOf(existing)) === JSON.stringify(draft))
    return { id: existing.id, version: existing.version, changed: false, flaggedTasks: 0 };

  return db.$transaction(
    async (tx) => {
      const version = existing ? existing.version + 1 : 1;
      const sop = existing
        ? await tx.sop.update({
            where: { id: existing.id },
            data: {
              title: draft.title,
              taskTypes: draft.taskTypes,
              platforms: draft.platforms,
              isActive: draft.isActive,
              version,
            },
          })
        : await tx.sop.create({
            data: {
              kind,
              clientId,
              title: draft.title,
              taskTypes: draft.taskTypes,
              platforms: draft.platforms,
              isActive: draft.isActive,
              version,
            },
          });

      // Items: update kept ones in place (tick history stays linked), add new, deactivate dropped.
      const keptIds = new Set(nextItems.filter((i) => i.id).map((i) => i.id!));
      if (existing) {
        const dropped = existing.items
          .filter((e) => e.isActive && !keptIds.has(e.id))
          .map((e) => e.id);
        if (dropped.length)
          await tx.sopItem.updateMany({
            where: { id: { in: dropped } },
            data: { isActive: false },
          });
      }
      for (const i of nextItems) {
        const data = {
          text: i.text,
          isRequired: i.isRequired,
          phase: i.phase,
          helpUrl: i.helpUrl,
          order: i.order,
          isActive: true,
        };
        if (i.id) await tx.sopItem.update({ where: { id: i.id }, data });
        else await tx.sopItem.create({ data: { ...data, sopId: sop.id } });
      }

      const fresh = await tx.sop.findUniqueOrThrow({
        where: { id: sop.id },
        include: { items: true },
      });
      const snapshot = snapshotOf(fresh);
      await tx.sopVersion.create({
        data: {
          sopId: sop.id,
          version,
          snapshot: {
            ...snapshot,
            changeNote: input.changeNote ?? null,
          } as unknown as Prisma.InputJsonValue,
          changedById: actor.type === "USER" ? actor.id : null,
        },
      });
      const flaggedTasks = await flagOutdatedTasks(tx, fresh.id);
      await logActivity(tx, actor, {
        entityType: "sop",
        entityId: sop.id,
        action: existing ? "sop.updated" : "sop.created",
        data: { version, flaggedTasks, changeNote: input.changeNote ?? null },
      });
      if (existing) await emitEvent(tx, actor, "sop.updated", { sopId: sop.id, version });
      else await emitEvent(tx, actor, "sop.created", { sopId: sop.id, kind, clientId });
      return { id: sop.id, version, changed: true, flaggedTasks };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

/* ───────────────────────── outdated checklists ───────────────────────── */

type TaskForDiff = {
  id: string;
  clientId: string;
  typeCode: string;
  platform: Platform | null;
  checklist: {
    id: string;
    sopItemId: string | null;
    textSnapshot: string;
    isRequired: boolean;
    phase: "SUBMIT" | "REVIEW";
    helpUrl: string | null;
    sopItem: { sopId: string } | null;
  }[];
};

const CHECKLIST_SELECT = {
  id: true,
  sopItemId: true,
  textSnapshot: true,
  isRequired: true,
  phase: true,
  helpUrl: true,
  sopItem: { select: { sopId: true } },
} as const;

/** Active SOPs (with active items) that could apply to tasks of these clients. */
async function loadLatestSops(tx: DbOrTx, clientIds: string[]) {
  return tx.sop.findMany({
    where: {
      isActive: true,
      deletedAt: null,
      OR: [{ kind: "STANDARD" }, { kind: "CLIENT", clientId: { in: clientIds } }],
    },
    include: { items: { where: { isActive: true }, orderBy: { order: "asc" } } },
  });
}

type LoadedSop = Awaited<ReturnType<typeof loadLatestSops>>[number];

function diffForTask(task: TaskForDiff, sops: LoadedSop[]): ChecklistDiff {
  const applicable: LatestSop[] = sops
    .filter((s) =>
      sopApplies(s, { clientId: task.clientId, typeCode: task.typeCode, platform: task.platform }),
    )
    .map((s) => ({ id: s.id, kind: s.kind, version: s.version, items: s.items }));
  return checklistDiff(
    task.checklist.map((c) => ({ ...c, sopId: c.sopItem?.sopId ?? null })),
    applicable,
  );
}

/** After an SOP save: set/clear `sopOutdated` on open tasks touched by it. */
async function flagOutdatedTasks(tx: Tx, sopId: string) {
  const sop = await tx.sop.findUniqueOrThrow({ where: { id: sopId } });
  const tasks = await tx.task.findMany({
    where: {
      deletedAt: null,
      cancelledAt: null,
      status: { in: [...LIVE_CHECKLIST_STATUSES] },
      checklist: { some: {} },
      ...(sop.kind === "CLIENT" ? { clientId: sop.clientId! } : {}),
    },
    select: {
      id: true,
      clientId: true,
      typeCode: true,
      platform: true,
      sopOutdated: true,
      checklist: { select: CHECKLIST_SELECT },
    },
  });
  if (!tasks.length) return 0;
  const sops = await loadLatestSops(tx, [...new Set(tasks.map((t) => t.clientId))]);
  const outdated: string[] = [];
  const current: string[] = [];
  for (const t of tasks) (diffIsEmpty(diffForTask(t, sops)) ? current : outdated).push(t.id);
  if (outdated.length)
    await tx.task.updateMany({ where: { id: { in: outdated } }, data: { sopOutdated: true } });
  if (current.length)
    await tx.task.updateMany({
      where: { id: { in: current }, sopOutdated: true },
      data: { sopOutdated: false },
    });
  return outdated.length;
}

/** Live diff for one task (task detail banner). Empty for tasks without a live checklist. */
export async function getChecklistDiff(taskId: string) {
  const task = await db.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      clientId: true,
      typeCode: true,
      platform: true,
      status: true,
      checklist: { select: CHECKLIST_SELECT },
    },
  });
  if (
    !task ||
    !task.checklist.length ||
    !(LIVE_CHECKLIST_STATUSES as readonly string[]).includes(task.status)
  )
    return null;
  const sops = await loadLatestSops(db, [task.clientId]);
  const d = diffForTask(task, sops);
  return diffIsEmpty(d) ? null : d;
}

/** "Pull latest": bring a task's checklist up to the current SOP versions (PM or assignee). */
export async function pullLatestChecklist(actor: Actor, raw: unknown) {
  const { taskId } = PullLatestSchema.parse(raw);
  const task = await db.task.findFirst({
    where: { id: taskId, deletedAt: null, cancelledAt: null },
    select: {
      id: true,
      clientId: true,
      typeCode: true,
      platform: true,
      status: true,
      assigneeId: true,
      collaborators: { select: { userId: true } },
      client: { select: { executionPmId: true, commsPmId: true } },
      checklist: { select: CHECKLIST_SELECT },
    },
  });
  if (!task) throw notFound("Task");
  const resource = {
    assigneeId: task.assigneeId,
    collaboratorIds: task.collaborators.map((c) => c.userId),
    ...task.client,
  };
  if (!canSeeTask(actor, resource)) throw notFound("Task");
  if (!can(actor, "task.work", resource) && !can(actor, "task.edit", resource)) throw forbidden();
  if (!(LIVE_CHECKLIST_STATUSES as readonly string[]).includes(task.status))
    throw conflict("This task's checklist is frozen at its current status.");

  return db.$transaction(async (tx) => {
    const sops = await loadLatestSops(tx, [task.clientId]);
    const d = diffForTask(task, sops);
    if (d.removed.length)
      await tx.taskChecklistItem.deleteMany({
        where: { id: { in: d.removed.map((r) => r.rowId) } },
      });
    for (const c of d.changed) {
      // Wording or rules changed: the old tick no longer vouches for the new text.
      await tx.taskChecklistItem.update({
        where: { id: c.rowId },
        data: {
          textSnapshot: c.item.text,
          isRequired: c.item.isRequired,
          phase: c.item.phase,
          helpUrl: c.item.helpUrl,
          sopVersion: c.sop.version,
          order: (c.sop.kind === "CLIENT" ? CLIENT_ITEM_ORDER_OFFSET : 0) + c.item.order,
          checkedAt: null,
          checkedById: null,
          skippedReason: null,
        },
      });
    }
    if (d.added.length)
      await tx.taskChecklistItem.createMany({
        data: d.added.map(({ sop, item }) => ({
          taskId: task.id,
          sopItemId: item.id,
          sopKind: sop.kind,
          textSnapshot: item.text,
          sopVersion: sop.version,
          isRequired: item.isRequired,
          phase: item.phase,
          order: (sop.kind === "CLIENT" ? CLIENT_ITEM_ORDER_OFFSET : 0) + item.order,
          helpUrl: item.helpUrl,
        })),
      });
    await tx.task.update({ where: { id: task.id }, data: { sopOutdated: false } });
    const counts = { added: d.added.length, changed: d.changed.length, removed: d.removed.length };
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: task.id,
      action: "checklist.pulled_latest",
      data: counts,
    });
    await emitEvent(tx, actor, "checklist.pulled_latest", { taskId: task.id, ...counts });
    return counts;
  });
}

/** Skip an optional item with a short reason (PLAN §4.3.4). Required items can't be skipped. */
export async function skipChecklistItem(actor: Actor, raw: unknown) {
  const input = SkipItemSchema.parse(raw);
  const item = await db.taskChecklistItem.findFirst({
    where: { id: input.itemId, taskId: input.taskId },
    include: {
      task: {
        select: {
          id: true,
          status: true,
          assigneeId: true,
          deletedAt: true,
          collaborators: { select: { userId: true } },
          client: { select: { executionPmId: true, commsPmId: true } },
        },
      },
    },
  });
  if (!item || item.task.deletedAt) throw notFound("Checklist item");
  const resource = {
    assigneeId: item.task.assigneeId,
    collaboratorIds: item.task.collaborators.map((c) => c.userId),
    ...item.task.client,
  };
  if (!canSeeTask(actor, resource)) throw notFound("Checklist item");
  assertCan(actor, "task.work", resource);
  if (item.isRequired) throw invalid("Required items can't be skipped.");
  if (item.phase !== "SUBMIT") throw invalid("Only assignee checklist items can be skipped.");
  if (!["IN_PROGRESS", "REVISION"].includes(item.task.status))
    throw invalid("Start the task before changing its checklist.");
  await db.$transaction(async (tx) => {
    await tx.taskChecklistItem.update({
      where: { id: item.id },
      data: { skippedReason: input.reason, checkedAt: null, checkedById: null },
    });
    await logActivity(tx, actor, {
      entityType: "task",
      entityId: item.taskId,
      action: "checklist.skipped",
      note: input.reason,
      data: { itemId: item.id, text: item.textSnapshot },
    });
    await emitEvent(tx, actor, "checklist.item_skipped", {
      taskId: item.taskId,
      itemId: item.id,
      reason: input.reason,
    });
  });
}

/* ───────────────────────── queries ───────────────────────── */

export type SopFilters = {
  kind?: "STANDARD" | "CLIENT";
  client?: string;
  type?: string;
  platform?: Platform;
  active?: "1" | "0";
  q?: string;
};

export async function listSops(actor: Actor, f: SopFilters) {
  assertCan(actor, "sop.view");
  const and: Prisma.SopWhereInput[] = [{ deletedAt: null }];
  if (f.kind) and.push({ kind: f.kind });
  if (f.client) and.push({ client: { code: f.client } });
  if (f.type) and.push({ OR: [{ taskTypes: { has: f.type } }, { taskTypes: { isEmpty: true } }] });
  if (f.platform)
    and.push({ OR: [{ platforms: { has: f.platform } }, { platforms: { isEmpty: true } }] });
  if (f.active === "1") and.push({ isActive: true });
  if (f.active === "0") and.push({ isActive: false });
  if (f.q) and.push({ title: { contains: f.q, mode: "insensitive" } });
  const sops = await db.sop.findMany({
    where: { AND: and },
    orderBy: [{ kind: "desc" }, { title: "asc" }],
    include: {
      client: { select: { code: true, name: true } },
      items: { where: { isActive: true }, select: { phase: true, isRequired: true } },
      versions: {
        orderBy: { version: "desc" },
        take: 1,
        select: { createdAt: true, changedBy: { select: { name: true } } },
      },
    },
  });
  return sops.map((s) => ({
    id: s.id,
    kind: s.kind,
    title: s.title,
    client: s.client,
    taskTypes: s.taskTypes,
    platforms: s.platforms,
    isActive: s.isActive,
    version: s.version,
    submitItems: s.items.filter((i) => i.phase === "SUBMIT").length,
    reviewItems: s.items.filter((i) => i.phase === "REVIEW").length,
    lastChange: s.versions[0] ?? null,
    canEdit: can(actor, manageAction(s.kind)),
  }));
}

export async function getSop(actor: Actor, id: string) {
  assertCan(actor, "sop.view");
  const sop = await db.sop.findFirst({
    where: { id, deletedAt: null },
    include: {
      client: { select: { id: true, code: true, name: true } },
      items: { where: { isActive: true }, orderBy: { order: "asc" } },
      versions: {
        orderBy: { version: "desc" },
        include: { changedBy: { select: { id: true, name: true, colour: true, avatarUrl: true } } },
      },
    },
  });
  if (!sop) throw notFound("SOP");
  const openTasks = await db.task.count({
    where: {
      deletedAt: null,
      cancelledAt: null,
      status: { in: [...LIVE_CHECKLIST_STATUSES] },
      checklist: { some: { sopItem: { sopId: sop.id } } },
    },
  });
  return { ...sop, openTasks, canEdit: can(actor, manageAction(sop.kind)) };
}

/** Preview the checklist a task would get for client + type + platform (PLAN §4.4). */
export async function previewChecklist(
  actor: Actor,
  args: { clientId?: string; typeCode: string; platform: Platform | null },
) {
  assertCan(actor, "sop.view");
  const sops = await loadLatestSops(db, args.clientId ? [args.clientId] : []);
  return sops
    .filter((s) =>
      sopApplies(s, {
        clientId: args.clientId ?? "__none__",
        typeCode: args.typeCode,
        platform: args.platform,
      }),
    )
    .sort((a, b) =>
      a.kind === b.kind ? a.title.localeCompare(b.title) : a.kind === "CLIENT" ? -1 : 1,
    )
    .map((s) => ({ id: s.id, kind: s.kind, title: s.title, version: s.version, items: s.items }));
}

/** Active client instructions that apply to a task (highlighted panel on task detail). */
export async function instructionsForTask(task: {
  clientId: string;
  typeCode: string;
  platform: Platform | null;
}) {
  const sops = await db.sop.findMany({
    where: { kind: "CLIENT", clientId: task.clientId, isActive: true, deletedAt: null },
    include: { items: { where: { isActive: true, phase: "SUBMIT" }, orderBy: { order: "asc" } } },
  });
  return sops
    .filter((s) => sopApplies(s, task))
    .map((s) => ({
      id: s.id,
      title: s.title,
      items: s.items.map((i) => ({ id: i.id, text: i.text, isRequired: i.isRequired })),
    }));
}
