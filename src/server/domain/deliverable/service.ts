import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Platform, TaskStatus } from "@/generated/prisma/enums";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import { emitEvent } from "@/server/events/emit";
import {
  CopyPlanSchema,
  PlanRefSchema,
  SavePlanSchema,
  SaveTemplateSchema,
} from "@/lib/schemas/deliverable";
import { addDays, formatDate, isWeekend, monthKey, toDateKey, todayKey } from "@/lib/date";
import { logActivity } from "../activity";
import type { Actor } from "../actor";
import { conflict, invalid, notFound } from "../errors";
import { getHolidays, getRhythmDefaults } from "../settings";
import { PLATFORM_LABELS } from "../task/codes";
import type { DraftRow } from "../task/rows";
import {
  behindScore,
  dueBefore,
  prevMonth,
  rhythmDates,
  shiftMonth,
  trackStatus,
  type TrackStatus,
} from "./schedule";

/** "Story" → "Stories", "Reel" → "Reels". */
const plural = (w: string) =>
  /[^aeiou]y$/i.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|ch|sh)$/i.test(w) ? `${w}es` : `${w}s`;

const monthLabel = (m: string) => formatDate(`${m}-01`).slice(3); // "Jan 2027"

/* ───────────────────────── plans ───────────────────────── */

export async function getPlan(actor: Actor, clientId: string, month: string) {
  assertCan(actor, "client.view");
  const [plan, defaultPlan, months] = await Promise.all([
    db.deliverablePlan.findUnique({
      where: { clientId_month: { clientId, month } },
      include: {
        lines: { include: { type: true }, orderBy: [{ platform: "asc" }, { typeCode: "asc" }] },
      },
    }),
    db.deliverablePlan.findFirst({
      where: { clientId, isDefault: true },
      select: { id: true, month: true },
    }),
    db.deliverablePlan.findMany({
      where: { clientId },
      select: { month: true },
      orderBy: { month: "asc" },
    }),
  ]);
  return { plan, defaultPlan, months: months.map((m) => m.month) };
}

/** Save a month's plan lines. Lines that already have tasks can change but not disappear. */
export async function savePlan(actor: Actor, raw: unknown) {
  assertCan(actor, "plan.manage");
  const input = SavePlanSchema.parse(raw);
  const client = await db.client.findFirst({
    where: { id: input.clientId, deletedAt: null },
    select: { id: true },
  });
  if (!client) throw notFound("Client");
  const types = await db.taskType.findMany({ select: { code: true } });
  const bad = input.lines.find((l) => !types.some((t) => t.code === l.typeCode));
  if (bad) throw invalid(`Unknown task type ${bad.typeCode}.`);
  const keys = input.lines.map((l) => `${l.platform ?? ""}|${l.typeCode}`);
  if (new Set(keys).size !== keys.length)
    throw invalid("Each platform + type should appear once. Merge duplicate lines.");

  return db.$transaction(async (tx) => {
    const plan = await tx.deliverablePlan.upsert({
      where: { clientId_month: { clientId: client.id, month: input.month } },
      create: { clientId: client.id, month: input.month },
      update: {},
      include: {
        lines: {
          include: {
            _count: { select: { tasks: { where: { cancelledAt: null, deletedAt: null } } } },
          },
        },
      },
    });
    const keep = new Set(input.lines.filter((l) => l.id).map((l) => l.id!));
    const removed = plan.lines.filter((l) => !keep.has(l.id));
    const blocked = removed.find((l) => l._count.tasks > 0);
    if (blocked)
      throw conflict(
        "A line that already has tasks can't be removed. Set its quantity instead, or cancel its tasks first.",
      );
    if (removed.length)
      await tx.deliverableLine.deleteMany({ where: { id: { in: removed.map((l) => l.id) } } });
    for (const l of input.lines) {
      const data = {
        platform: l.platform,
        typeCode: l.typeCode,
        quantity: l.quantity,
        rhythm: l.weekdays.length ? { weekdays: l.weekdays } : undefined,
      };
      if (l.id) {
        if (!plan.lines.some((x) => x.id === l.id))
          throw invalid("A line doesn't belong to this plan. Reload and try again.");
        await tx.deliverableLine.update({
          where: { id: l.id },
          data: { ...data, rhythm: data.rhythm ?? {} },
        });
      } else await tx.deliverableLine.create({ data: { ...data, planId: plan.id } });
    }
    await logActivity(tx, actor, {
      entityType: "plan",
      entityId: plan.id,
      action: "plan.updated",
      data: { clientId: client.id, month: input.month, lines: input.lines.length },
    });
    await emitEvent(tx, actor, "plan.updated", {
      planId: plan.id,
      clientId: client.id,
      month: input.month,
    });
    return { planId: plan.id };
  });
}

/** Mark a month's plan as the client's package default (used by "copy forward"). */
export async function setDefaultPlan(actor: Actor, raw: unknown) {
  assertCan(actor, "plan.manage");
  const { clientId, month } = PlanRefSchema.parse(raw);
  const plan = await db.deliverablePlan.findUnique({
    where: { clientId_month: { clientId, month } },
  });
  if (!plan) throw notFound("Plan");
  await db.$transaction([
    db.deliverablePlan.updateMany({ where: { clientId }, data: { isDefault: false } }),
    db.deliverablePlan.update({ where: { id: plan.id }, data: { isDefault: true } }),
  ]);
}

/** Copy a plan (or the package default) into another month. */
export async function copyPlan(actor: Actor, raw: unknown) {
  assertCan(actor, "plan.manage");
  const input = CopyPlanSchema.parse(raw);
  const source = input.fromMonth
    ? await db.deliverablePlan.findUnique({
        where: { clientId_month: { clientId: input.clientId, month: input.fromMonth } },
        include: { lines: true },
      })
    : await db.deliverablePlan.findFirst({
        where: { clientId: input.clientId, isDefault: true },
        include: { lines: true },
      });
  if (!source || !source.lines.length)
    throw invalid("There's no plan to copy from. Set one month as the package default first.");
  const target = await db.deliverablePlan.findUnique({
    where: { clientId_month: { clientId: input.clientId, month: input.toMonth } },
    include: { lines: true },
  });
  if (target?.lines.length)
    throw conflict(`${monthLabel(input.toMonth)} already has a plan. Edit it instead.`);
  return savePlan(actor, {
    clientId: input.clientId,
    month: input.toMonth,
    lines: source.lines.map((l) => ({
      platform: l.platform,
      typeCode: l.typeCode,
      quantity: l.quantity,
      weekdays: (l.rhythm as { weekdays?: number[] } | null)?.weekdays ?? [],
    })),
  });
}

/* ───────────────────────── rows for the bulk table ───────────────────────── */

function nextWorkingDay(d: string, holidays: Set<string>) {
  let x = d;
  while (isWeekend(x) || holidays.has(x)) x = addDays(x, 1);
  return x;
}

/** Most frequent assignee per type+platform for a client last month (a good default). */
async function usualAssignees(clientId: string, month: string) {
  const prev = prevMonth(month);
  const tasks = await db.task.findMany({
    where: {
      clientId,
      deletedAt: null,
      cancelledAt: null,
      kind: "REGULAR",
      deliverableLine: { plan: { month: { in: [prev, month] } } },
      assignee: { isActive: true },
    },
    select: { typeCode: true, platform: true, assigneeId: true },
  });
  const counts = new Map<string, Map<string, number>>();
  for (const t of tasks) {
    if (!t.assigneeId) continue;
    const k = `${t.platform ?? ""}|${t.typeCode}`;
    const m = counts.get(k) ?? new Map<string, number>();
    m.set(t.assigneeId, (m.get(t.assigneeId) ?? 0) + 1);
    counts.set(k, m);
  }
  return (platform: Platform | null, typeCode: string) => {
    const m = counts.get(`${platform ?? ""}|${typeCode}`);
    if (!m) return "";
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  };
}

/**
 * "Generate from plan" (PLAN §5.1): draft rows for everything planned but not
 * yet created, spread by each line's rhythm. Nothing is written; the PM
 * reviews the rows in the bulk table before confirming.
 */
export async function planRows(
  actor: Actor,
  raw: unknown,
): Promise<{ rows: DraftRow[]; note: string }> {
  assertCan(actor, "task.create");
  const { clientId, month } = PlanRefSchema.parse(raw);
  const plan = await db.deliverablePlan.findUnique({
    where: { clientId_month: { clientId, month } },
    include: {
      lines: {
        include: {
          type: true,
          tasks: {
            where: { cancelledAt: null, deletedAt: null },
            select: { publishDate: true, dueDate: true },
          },
        },
      },
    },
  });
  if (!plan || !plan.lines.length)
    throw invalid(
      `No deliverable plan for ${monthLabel(month)} yet. Set it up on the client's Deliverables tab.`,
    );
  const [holidayList, rhythmDefaults, guess] = await Promise.all([
    getHolidays(),
    getRhythmDefaults(),
    usualAssignees(clientId, month),
  ]);
  const holidays = holidayList.map((h) => h.date);
  const today = todayKey();
  const startFrom = month === monthKey(today) ? addDays(today, 2) : undefined;
  const rows: DraftRow[] = [];
  let skipped = 0;
  for (const line of plan.lines) {
    const remaining = line.quantity - line.tasks.length;
    if (remaining <= 0) {
      skipped += line.quantity;
      continue;
    }
    const weekdays =
      (line.rhythm as { weekdays?: number[] } | null)?.weekdays ?? rhythmDefaults[line.typeCode];
    const publishing = line.type.defaultRequiresPublishing;
    let dates = rhythmDates(month, remaining, weekdays, holidays, startFrom);
    if (!publishing && !weekdays?.length) dates = dates.map(() => lastWorkingDay(month, holidays)); // e.g. reports at month end
    for (const d of dates) {
      rows.push({
        typeCode: line.typeCode,
        platform: line.platform ?? "",
        topic: "",
        assigneeId: guess(line.platform, line.typeCode),
        dueDate: publishing ? dueBefore(d, 2, holidays) : d,
        publishDate: publishing ? d : "",
        priority: "MEDIUM",
        requiresPublishing: publishing,
        brief: `${line.platform ? PLATFORM_LABELS[line.platform] + " " : ""}${line.type.name.toLowerCase()} for ${monthLabel(month)}, per the monthly plan.`,
        deliverableLineId: line.id,
      });
    }
    skipped += line.tasks.length;
  }
  rows.sort((a, b) => (a.publishDate || a.dueDate).localeCompare(b.publishDate || b.dueDate));
  return {
    rows,
    note: rows.length
      ? `${rows.length} task${rows.length === 1 ? "" : "s"} still to create for ${monthLabel(month)}${skipped ? ` (${skipped} already exist)` : ""}. Add topics and briefs, then create.`
      : `Everything in the ${monthLabel(month)} plan already has a task.`,
  };
}

function lastWorkingDay(month: string, holidays: string[]) {
  const off = new Set(holidays);
  let d = shiftMonth(`${month}-01`, 1);
  do d = addDays(d, -1);
  while (isWeekend(d) || off.has(d));
  return d;
}

/** "Copy last month": last month's regular tasks as rows one month later. */
export async function copyLastMonthRows(
  actor: Actor,
  raw: unknown,
): Promise<{ rows: DraftRow[]; note: string }> {
  assertCan(actor, "task.create");
  const { clientId, month } = PlanRefSchema.parse(raw);
  const from = prevMonth(month);
  const [tasks, holidayList, plan] = await Promise.all([
    db.task.findMany({
      where: {
        clientId,
        kind: "REGULAR",
        deletedAt: null,
        cancelledAt: null,
        OR: [
          { publishDate: { gte: new Date(`${from}-01`), lt: new Date(`${month}-01`) } },
          {
            publishDate: null,
            dueDate: { gte: new Date(`${from}-01`), lt: new Date(`${month}-01`) },
          },
        ],
      },
      orderBy: [{ publishDate: "asc" }, { dueDate: "asc" }],
      select: {
        typeCode: true,
        platform: true,
        assigneeId: true,
        priority: true,
        requiresPublishing: true,
        brief: true,
        publishDate: true,
        dueDate: true,
      },
    }),
    getHolidays(),
    db.deliverablePlan.findUnique({
      where: { clientId_month: { clientId, month } },
      include: { lines: true },
    }),
  ]);
  const off = new Set(holidayList.map((h) => h.date));
  const holidays = [...off];
  const rows: DraftRow[] = tasks.map((t) => {
    const base = toDateKey(t.publishDate ?? t.dueDate);
    const d = nextWorkingDay(shiftMonth(base, 1), off);
    const line = plan?.lines.find((l) => l.typeCode === t.typeCode && l.platform === t.platform);
    return {
      typeCode: t.typeCode,
      platform: t.platform ?? "",
      topic: "",
      assigneeId: t.assigneeId ?? "",
      dueDate: t.requiresPublishing ? dueBefore(d, 2, holidays) : d,
      publishDate: t.requiresPublishing ? d : "",
      priority: t.priority,
      requiresPublishing: t.requiresPublishing,
      brief: t.brief,
      deliverableLineId: line?.id,
    };
  });
  return {
    rows,
    note: rows.length
      ? `Copied ${rows.length} task${rows.length === 1 ? "" : "s"} from ${monthLabel(from)}, moved one month on. Topics are blank on purpose.`
      : `No regular tasks found in ${monthLabel(from)}.`,
  };
}

/* ───────────────────────── templates ───────────────────────── */

export async function listTemplates(clientId?: string) {
  return db.taskTemplate.findMany({
    where: { OR: [{ clientId: null }, ...(clientId ? [{ clientId }] : [])] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, clientId: true, rows: true },
  });
}

export async function saveTemplate(actor: Actor, raw: unknown) {
  assertCan(actor, "task.create");
  const input = SaveTemplateSchema.parse(raw);
  // Dates never belong in a template; they're set when it's applied.
  const rows = input.rows.map((r) => {
    const x = r as Partial<DraftRow>;
    return {
      typeCode: x.typeCode ?? "",
      platform: x.platform ?? "",
      topic: x.topic ?? "",
      assigneeId: x.assigneeId ?? "",
      priority: x.priority ?? "MEDIUM",
      requiresPublishing: !!x.requiresPublishing,
      brief: x.brief ?? "",
    };
  });
  const t = await db.taskTemplate.create({
    data: {
      name: input.name,
      clientId: input.clientId ?? null,
      rows: rows as Prisma.InputJsonValue,
    },
  });
  return { id: t.id, count: rows.length };
}

/* ───────────────────────── trackers ───────────────────────── */

type Bucket = "toDo" | "inProgress" | "inReview" | "approved" | "published";
const BUCKET: Record<TaskStatus, Bucket> = {
  TODO: "toDo",
  IN_PROGRESS: "inProgress",
  ON_HOLD: "inProgress",
  IN_REVIEW: "inReview",
  REVISION: "inReview",
  APPROVED: "approved",
  SCHEDULED: "approved",
  PUBLISHED: "published",
  COMPLETED: "published",
};

export type TrackerLine = {
  id: string;
  label: string;
  platform: Platform | null;
  typeCode: string;
  planned: number;
  created: number;
  toDo: number;
  inProgress: number;
  inReview: number;
  approved: number;
  published: number;
  spilled: number;
  status: TrackStatus;
};

export type ClientTracker = {
  client: { id: string; code: string; name: string; logoUrl: string | null };
  month: string;
  lines: TrackerLine[];
  planned: number;
  delivered: number;
  pct: number;
  status: TrackStatus;
  score: number;
};

/** Deliverables tracker for one client or all clients (PLAN §5.2), most behind first. */
export async function getTrackers(
  actor: Actor,
  args: { month: string; clientId?: string },
): Promise<ClientTracker[]> {
  assertCan(actor, "client.view");
  const today = todayKey();
  const plans = await db.deliverablePlan.findMany({
    where: {
      month: args.month,
      client: { deletedAt: null },
      ...(args.clientId ? { clientId: args.clientId } : {}),
    },
    include: {
      client: { select: { id: true, code: true, name: true, logoUrl: true } },
      lines: {
        include: {
          type: { select: { name: true } },
          tasks: {
            where: { cancelledAt: null, deletedAt: null },
            select: { status: true, spilloverCount: true, spilledFromMonth: true },
          },
        },
        orderBy: [{ platform: "asc" }, { typeCode: "asc" }],
      },
    },
  });
  return plans
    .filter((p) => p.lines.length)
    .map((p) => {
      const lines: TrackerLine[] = p.lines.map((l) => {
        const b = { toDo: 0, inProgress: 0, inReview: 0, approved: 0, published: 0 };
        for (const t of l.tasks) b[BUCKET[t.status]]++;
        const spilled = l.tasks.filter(
          (t) => t.spilloverCount > 0 || t.spilledFromMonth === args.month,
        ).length;
        return {
          id: l.id,
          label: `${l.platform ? PLATFORM_LABELS[l.platform] + " " : ""}${l.quantity === 1 ? l.type.name : plural(l.type.name)}`,
          platform: l.platform,
          typeCode: l.typeCode,
          planned: l.quantity,
          created: l.tasks.length,
          ...b,
          spilled,
          status: trackStatus(b.published, l.quantity, args.month, today),
        };
      });
      const planned = lines.reduce((a, l) => a + l.planned, 0);
      const delivered = lines.reduce((a, l) => a + Math.min(l.published, l.planned), 0);
      return {
        client: p.client,
        month: args.month,
        lines,
        planned,
        delivered,
        pct: planned ? Math.round((delivered / planned) * 100) : 100,
        status: trackStatus(delivered, planned, args.month, today),
        score: behindScore(delivered, planned, args.month, today),
      };
    })
    .sort((a, b) => a.score - b.score);
}
