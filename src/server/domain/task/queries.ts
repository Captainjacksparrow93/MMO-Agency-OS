import "server-only";
import type { TaskStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { assertCan, can } from "@/server/auth/permissions";
import { addDays, fromDateKey, monthKey, toDateKey, todayKey } from "@/lib/date";
import type { Actor } from "../actor";
import { notFound } from "../errors";
import { getSetting } from "../settings";
import { canSeeTask, getTaskSnapshot } from "./service";
import { OPEN_STATUSES, TASK_STATUSES } from "./status";
import { compareTasks, periodRange, tabRange, type PeriodId, type TaskFilters } from "./filters";
import { availableTransitions } from "./transitions";
import { getChecklistDiff, instructionsForTask } from "../sop/service";
import { diffSummary } from "../sop/diff";

/** Tasks visible to the actor: everyone's for PMs/Admin, own/collaborating for team members. */
export function visibleTaskWhere(actor: Actor): Prisma.TaskWhereInput {
  const base: Prisma.TaskWhereInput = { deletedAt: null, cancelledAt: null };
  if (can(actor, "task.viewAll") || actor.type !== "USER") return base;
  return {
    ...base,
    OR: [{ assigneeId: actor.id }, { collaborators: { some: { userId: actor.id } } }],
  };
}

const PERSON = { id: true, name: true, colour: true, avatarUrl: true } as const;

const LIST_SELECT = {
  id: true,
  code: true,
  title: true,
  kind: true,
  status: true,
  reviewStage: true,
  revisionSource: true,
  priority: true,
  platform: true,
  typeCode: true,
  dueDate: true,
  dueTime: true,
  publishDate: true,
  spilloverCount: true,
  spilloverReason: true,
  spilledFromMonth: true,
  originalDueDate: true,
  assigneeId: true,
  assignee: { select: PERSON },
  client: { select: { id: true, code: true, name: true } },
} satisfies Prisma.TaskSelect;

type RawListTask = Prisma.TaskGetPayload<{ select: typeof LIST_SELECT }>;

export type ListTask = Omit<RawListTask, "dueDate" | "publishDate" | "originalDueDate"> & {
  dueDate: string;
  publishDate: string | null;
  originalDueDate: string | null;
  overdue: boolean;
};

function toListTask(t: RawListTask, today: string): ListTask {
  const due = toDateKey(t.dueDate);
  return {
    ...t,
    dueDate: due,
    publishDate: t.publishDate ? toDateKey(t.publishDate) : null,
    originalDueDate: t.originalDueDate ? toDateKey(t.originalDueDate) : null,
    overdue: due < today && (OPEN_STATUSES as readonly string[]).includes(t.status),
  };
}

export const LIST_LIMIT = 600;

/** Tasks for the Tasks page: tab date range + filters (PLAN §7.2). */
export async function listTasks(actor: Actor, f: TaskFilters) {
  assertCan(actor, "task.view");
  const today = todayKey();
  const and: Prisma.TaskWhereInput[] = [visibleTaskWhere(actor)];

  const range = tabRange(f, today);
  if (f.tab === "adhoc") and.push({ kind: "ADHOC" });
  else if (range) {
    const dueIn = { dueDate: { gte: fromDateKey(range.from), lte: fromDateKey(range.to) } };
    // "Today" also carries everything still open from earlier days, flagged overdue.
    if (f.tab === "today")
      and.push({
        OR: [dueIn, { dueDate: { lt: fromDateKey(today) }, status: { in: [...OPEN_STATUSES] } }],
      });
    else and.push(dueIn);
  }
  if (f.client) and.push({ client: { code: f.client } });
  if (f.assignee === "none") and.push({ assigneeId: null });
  else if (f.assignee) and.push({ assigneeId: f.assignee });
  if (f.status === "OPEN") and.push({ status: { in: [...OPEN_STATUSES] } });
  else if (f.status) and.push({ status: f.status });
  if (f.kind) and.push({ kind: f.kind });
  if (f.type) and.push({ typeCode: f.type });
  if (f.platform) and.push({ platform: f.platform });
  if (f.priority) and.push({ priority: f.priority });
  if (f.overdue)
    and.push({ dueDate: { lt: fromDateKey(today) }, status: { in: [...OPEN_STATUSES] } });
  if (f.spilled) and.push({ spilloverCount: { gt: 0 } });
  if (f.q) {
    const q = f.q.trim();
    and.push({
      OR: [
        { code: { contains: q.toUpperCase() } },
        { title: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const rows = await db.task.findMany({
    where: { AND: and },
    select: LIST_SELECT,
    orderBy: [{ dueDate: "asc" }, { dueTime: "asc" }, { code: "asc" }],
    take: LIST_LIMIT + 1,
  });
  const tasks = rows
    .slice(0, LIST_LIMIT)
    .map((t) => toListTask(t, today))
    .sort(compareTasks);
  return { tasks, truncated: rows.length > LIST_LIMIT, today, range };
}

export type PersonCard = {
  user: {
    id: string;
    name: string;
    colour: string;
    avatarUrl: string | null;
    title: string | null;
    roles: string[];
  } | null;
  tasks: ListTask[];
  counts: { today: number; overdue: number; revision: number };
};

/** Group into one card per person (PLAN §7.2 "By person"). */
export async function groupByPerson(
  actor: Actor,
  tasks: ListTask[],
  today: string,
): Promise<PersonCard[]> {
  const people = await db.user.findMany({
    where: { isActive: true, deletedAt: null },
    select: { id: true, name: true, colour: true, avatarUrl: true, title: true, roles: true },
    orderBy: { name: "asc" },
  });
  const viewAll = can(actor, "task.viewAll");
  const shown = people.filter((p) =>
    viewAll
      ? p.roles.includes("TEAM_MEMBER") || tasks.some((t) => t.assigneeId === p.id)
      : p.id === actor.id || tasks.some((t) => t.assigneeId === p.id),
  );
  const cards: PersonCard[] = shown.map((p) => {
    const mine = tasks.filter((t) => t.assigneeId === p.id);
    return { user: p, tasks: mine, counts: counts(mine, today) };
  });
  const unassigned = tasks.filter((t) => !t.assigneeId);
  if (unassigned.length)
    cards.push({ user: null, tasks: unassigned, counts: counts(unassigned, today) });
  // Busiest first so problems surface; people with nothing sink to the end.
  return cards.sort(
    (a, b) => b.counts.overdue - a.counts.overdue || b.tasks.length - a.tasks.length,
  );
}

function counts(tasks: ListTask[], today: string) {
  return {
    today: tasks.filter((t) => t.dueDate === today).length,
    overdue: tasks.filter((t) => t.overdue).length,
    revision: tasks.filter((t) => t.status === "REVISION").length,
  };
}

/** Options for filter dropdowns and forms. */
export async function getTaskFormOptions() {
  const [clients, types, users] = await Promise.all([
    db.client.findMany({
      where: { deletedAt: null, status: { not: "CHURNED" } },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
    db.taskType.findMany({ where: { isActive: true }, orderBy: { order: "asc" } }),
    db.user.findMany({
      where: { isActive: true, deletedAt: null },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        colour: true,
        avatarUrl: true,
        roles: true,
        title: true,
        dailyTaskLimit: true,
      },
    }),
  ]);
  return { clients, types, users };
}

/* ───────────────────────── task detail ───────────────────────── */

export async function getTaskDetail(actor: Actor, code: string) {
  assertCan(actor, "task.view");
  const task = await db.task.findFirst({
    where: { code: code.toUpperCase(), deletedAt: null },
    include: {
      client: {
        select: {
          id: true,
          code: true,
          name: true,
          executionPmId: true,
          commsPmId: true,
          driveFolderUrl: true,
        },
      },
      type: true,
      assignee: { select: { ...PERSON, title: true } },
      collaborators: { include: { user: { select: PERSON } } },
      files: { where: { deletedAt: null }, orderBy: { createdAt: "asc" } },
      checklist: {
        orderBy: [{ phase: "asc" }, { order: "asc" }],
        include: { checkedBy: { select: PERSON } },
      },
      comments: { where: { deletedAt: null }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!task) throw notFound("Task");
  const collaboratorIds = task.collaborators.map((c) => c.userId);
  if (!canSeeTask(actor, { assigneeId: task.assigneeId, collaboratorIds })) throw notFound("Task");

  const [activity, people, snapshot, sopDiff, instructions, failures] = await Promise.all([
    db.activityLog.findMany({
      where: { entityType: "task", entityId: task.id },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    db.user.findMany({ select: { ...PERSON, isActive: true, roles: true } }),
    getTaskSnapshot(task.id),
    getChecklistDiff(task.id),
    instructionsForTask(task),
    db.checklistFailure.findMany({
      where: { taskId: task.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  const peopleById = Object.fromEntries(people.map((p) => [p.id, p]));
  const agentIds = [
    ...activity.filter((a) => a.actorType === "AGENT" && a.actorId).map((a) => a.actorId!),
    ...task.comments.filter((c) => c.authorType === "AGENT").map((c) => c.authorId),
  ];
  const agentsById = agentIds.length
    ? Object.fromEntries(
        (
          await db.agent.findMany({
            where: { id: { in: agentIds } },
            select: { id: true, name: true },
          })
        ).map((a) => [a.id, a.name]),
      )
    : {};
  const resource = {
    assigneeId: task.assigneeId,
    collaboratorIds,
    executionPmId: task.client.executionPmId,
    commsPmId: task.client.commsPmId,
  };
  const today = todayKey();
  const dueDate = toDateKey(task.dueDate);
  return {
    task: {
      ...task,
      dueDate,
      publishDate: task.publishDate ? toDateKey(task.publishDate) : null,
      originalDueDate: task.originalDueDate ? toDateKey(task.originalDueDate) : null,
      overdue: dueDate < today && (OPEN_STATUSES as readonly string[]).includes(task.status),
      estimatedHours: task.estimatedHours ? Number(task.estimatedHours) : null,
    },
    transitions: availableTransitions(actor, snapshot, {}, { ignoreInputGuards: true }),
    remaining: snapshot.requiredChecklistRemaining,
    activity,
    peopleById,
    agentsById: agentsById as Record<string, string>,
    activePeople: people.filter((p) => p.isActive),
    perms: {
      edit: can(actor, "task.edit", resource),
      assign: can(actor, "task.assign", resource),
      work: can(actor, "task.work", resource),
      reviewInternal: can(actor, "task.reviewInternal", resource),
      comment: can(actor, "task.comment", resource),
      attach: can(actor, "task.attach", resource),
      cancel: can(actor, "task.delete", resource),
      pullLatest: can(actor, "task.work", resource) || can(actor, "task.edit", resource),
      spillover: can(actor, "task.spillover", resource),
      split: can(actor, "task.create") && can(actor, "task.edit", resource),
    },
    sopDiff: sopDiff
      ? {
          summary: diffSummary(sopDiff),
          added: sopDiff.added.map((a) => a.item.text),
          changed: sopDiff.changed.map((c) => c.item.text),
          removed: sopDiff.removed.map((r) => r.text),
        }
      : null,
    instructions,
    failures,
  };
}
export type TaskDetail = Awaited<ReturnType<typeof getTaskDetail>>;

/* ───────────────────────── command center ───────────────────────── */

export type StatusCounts = Record<TaskStatus, number> & {
  ALL: number;
  OVERDUE: number;
  ADHOC_OPEN: number;
  REVIEW_INTERNAL: number;
  REVIEW_CLIENT: number;
  SPILLED_MONTH: number;
};

/** Status count cards for the command center, optionally limited to a period by due date. */
export async function getStatusCounts(
  actor: Actor,
  period: PeriodId = "all",
): Promise<StatusCounts> {
  assertCan(actor, "task.view");
  const today = todayKey();
  const visible = visibleTaskWhere(actor);
  const range = periodRange(period, today);
  const where: Prisma.TaskWhereInput = range
    ? { AND: [visible, { dueDate: { gte: fromDateKey(range.from), lte: fromDateKey(range.to) } }] }
    : visible;
  const [grouped, review, overdue, adhoc, spilled] = await Promise.all([
    db.task.groupBy({ by: ["status"], where, _count: { _all: true } }),
    db.task.groupBy({
      by: ["reviewStage"],
      where: { AND: [where, { status: "IN_REVIEW" }] },
      _count: { _all: true },
    }),
    db.task.count({
      where: {
        AND: [where, { status: { in: [...OPEN_STATUSES] }, dueDate: { lt: fromDateKey(today) } }],
      },
    }),
    db.task.count({
      where: { AND: [where, { kind: "ADHOC", status: { in: [...OPEN_STATUSES] } }] },
    }),
    db.task.count({ where: { AND: [visible, { spilledFromMonth: monthKey(today) }] } }),
  ]);
  const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
  for (const g of grouped) counts[g.status] = g._count._all;
  const ALL = Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    ...counts,
    ALL,
    OVERDUE: overdue,
    ADHOC_OPEN: adhoc,
    REVIEW_INTERNAL: review.find((r) => r.reviewStage === "INTERNAL")?._count._all ?? 0,
    REVIEW_CLIENT: review.find((r) => r.reviewStage === "CLIENT")?._count._all ?? 0,
    SPILLED_MONTH: spilled,
  };
}

/** Today across the team, workload strip and upcoming publishes (PLAN §7.1). */
export async function getCommandCenter(actor: Actor) {
  assertCan(actor, "task.view");
  const today = todayKey();
  const visible = visibleTaskWhere(actor);
  const [todayRows, upcomingRows, people, defaultLimit] = await Promise.all([
    db.task.findMany({
      where: {
        AND: [
          visible,
          {
            OR: [
              { dueDate: fromDateKey(today) },
              { dueDate: { lt: fromDateKey(today) }, status: { in: [...OPEN_STATUSES] } },
            ],
          },
        ],
      },
      select: LIST_SELECT,
      take: 400,
    }),
    db.task.findMany({
      where: {
        AND: [
          visible,
          {
            publishDate: { gte: fromDateKey(today), lte: fromDateKey(addDays(today, 7)) },
            status: { in: [...OPEN_STATUSES] },
            requiresPublishing: true,
          },
        ],
      },
      select: LIST_SELECT,
      orderBy: [{ publishDate: "asc" }, { code: "asc" }],
      take: 30,
    }),
    db.user.findMany({
      where: { isActive: true, deletedAt: null },
      select: {
        id: true,
        name: true,
        colour: true,
        avatarUrl: true,
        roles: true,
        dailyTaskLimit: true,
      },
      orderBy: { name: "asc" },
    }),
    getSetting<number>("workload.defaultDailyLimit", 6),
  ]);
  const todayTasks = todayRows.map((t) => toListTask(t, today)).sort(compareTasks);
  const workload = people
    .filter((p) => p.roles.includes("TEAM_MEMBER") || todayTasks.some((t) => t.assigneeId === p.id))
    .filter((p) => can(actor, "task.viewAll") || p.id === actor.id)
    .map((p) => {
      const mine = todayTasks.filter((t) => t.assigneeId === p.id);
      return {
        user: p,
        today: mine.filter((t) => t.dueDate === today).length,
        overdue: mine.filter((t) => t.overdue).length,
        limit: p.dailyTaskLimit || defaultLimit,
        tasks: mine,
      };
    })
    .sort((a, b) => b.overdue - a.overdue || b.today - a.today);
  return {
    today,
    workload,
    upcoming: upcomingRows.map((t) => toListTask(t, today)),
  };
}
