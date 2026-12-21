import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { assertCan, can } from "@/server/auth/permissions";
import {
  addDays,
  daysBetween,
  fromDateKey,
  istDateKey,
  monthKey,
  toDateKey,
  todayKey,
} from "@/lib/date";
import type { Actor } from "../actor";
import { OPEN_STATUSES } from "./status";
import { compareTasks } from "./filters";

/*
 * PM dashboards (PLAN §7.7). Execution PM: internal review & team flow.
 * Client Comms PM: client hand-off, approvals and publishing.
 * `mine` limits everything to clients where the actor is the assigned PM.
 */

const PERSON = { id: true, name: true, colour: true, avatarUrl: true } as const;
const ROW = {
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
  sentToClientAt: true,
  updatedAt: true,
  assigneeId: true,
  assignee: { select: PERSON },
  client: { select: { id: true, code: true, name: true } },
} satisfies Prisma.TaskSelect;

type Raw = Prisma.TaskGetPayload<{ select: typeof ROW }>;
export type DeskTask = Omit<Raw, "dueDate" | "publishDate"> & {
  dueDate: string;
  publishDate: string | null;
  overdue: boolean;
};

const toRow = (t: Raw, today: string): DeskTask => {
  const due = toDateKey(t.dueDate);
  return {
    ...t,
    dueDate: due,
    publishDate: t.publishDate ? toDateKey(t.publishDate) : null,
    overdue: due < today && (OPEN_STATUSES as readonly string[]).includes(t.status),
  };
};

const live: Prisma.TaskWhereInput = { deletedAt: null, cancelledAt: null };
const CLIENT_CAUSED = ["CLIENT_INPUTS_MISSING", "CLIENT_APPROVAL_DELAYED"] as const;

/** Latest "entered this stage" time per task, from the audit log. */
async function enteredAt(taskIds: string[], transitions: string[]) {
  if (!taskIds.length) return new Map<string, Date>();
  const logs = await db.activityLog.findMany({
    where: { entityType: "task", entityId: { in: taskIds }, action: "task.status_changed" },
    orderBy: { createdAt: "desc" },
    select: { entityId: true, createdAt: true, data: true },
  });
  const out = new Map<string, Date>();
  for (const l of logs) {
    const tr = (l.data as { transition?: string } | null)?.transition;
    if (tr && transitions.includes(tr) && !out.has(l.entityId)) out.set(l.entityId, l.createdAt);
  }
  return out;
}

export async function deskScope(
  actor: Actor,
  want: "mine" | "all" | undefined,
  role: "execution" | "comms",
) {
  if (actor.type !== "USER")
    return { mine: false, clientWhere: {} as Prisma.TaskWhereInput, hasClients: false };
  const field = role === "execution" ? "executionPmId" : "commsPmId";
  const count = await db.client.count({ where: { [field]: actor.id, deletedAt: null } });
  const mine = want ? want === "mine" && count > 0 : count > 0;
  return {
    mine,
    hasClients: count > 0,
    clientWhere: mine ? ({ client: { [field]: actor.id } } as Prisma.TaskWhereInput) : {},
  };
}

export async function getExecutionDesk(actor: Actor, want?: "mine" | "all") {
  assertCan(actor, "task.reviewInternal");
  const today = todayKey();
  const scope = await deskScope(actor, want, "execution");
  const where = (w: Prisma.TaskWhereInput): Prisma.TaskWhereInput => ({
    AND: [live, scope.clientWhere, w],
  });
  const monthStart = new Date(`${monthKey(today)}-01T00:00:00+05:30`);

  const [review, unassigned, open, spillover, failures, people] = await Promise.all([
    db.task.findMany({
      where: where({ status: "IN_REVIEW", reviewStage: "INTERNAL" }),
      select: ROW,
      orderBy: { updatedAt: "asc" },
      take: 100,
    }),
    db.task.findMany({
      where: where({ assigneeId: null, status: { in: [...OPEN_STATUSES] } }),
      select: ROW,
      orderBy: { dueDate: "asc" },
      take: 50,
    }),
    db.task.findMany({
      where: where({ status: { in: [...OPEN_STATUSES] }, assigneeId: { not: null } }),
      select: { assigneeId: true, dueDate: true, status: true },
    }),
    // Still open from an earlier month: needs a spillover decision (bulk action ships in Phase 3).
    db.task.findMany({
      where: where({
        status: { in: [...OPEN_STATUSES] },
        dueDate: { lt: fromDateKey(`${monthKey(today)}-01`) },
      }),
      select: ROW,
      orderBy: { dueDate: "asc" },
      take: 50,
    }),
    db.checklistFailure.groupBy({
      by: ["text", "sopKind"],
      where: { createdAt: { gte: monthStart }, ...(scope.mine ? { task: scope.clientWhere } : {}) },
      _count: { _all: true },
      orderBy: { _count: { text: "desc" } },
      take: 10,
    }),
    db.user.findMany({
      where: { isActive: true, deletedAt: null },
      select: { ...PERSON, roles: true, dailyTaskLimit: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const submitted = await enteredAt(
    review.map((t) => t.id),
    ["submit", "resubmit"],
  );
  const workload = people
    .map((p) => {
      const mine = open.filter((t) => t.assigneeId === p.id);
      return {
        user: p,
        open: mine.length,
        today: mine.filter((t) => toDateKey(t.dueDate) === today).length,
        overdue: mine.filter((t) => toDateKey(t.dueDate) < today).length,
        revisions: mine.filter((t) => t.status === "REVISION").length,
      };
    })
    .filter((w) => w.open > 0 || w.user.roles.includes("TEAM_MEMBER"))
    .sort((a, b) => b.overdue - a.overdue || b.open - a.open);

  return {
    today,
    scope,
    reviewQueue: review.map((t) => {
      const at = submitted.get(t.id) ?? t.updatedAt;
      return {
        ...toRow(t, today),
        waitingDays: daysBetween(istDateKey(at), today),
        submittedAt: at,
      };
    }),
    unassigned: unassigned.map((t) => toRow(t, today)).sort(compareTasks),
    workload,
    spilloverQueue: spillover.map((t) => toRow(t, today)),
    mostFailed: failures.map((f) => ({ text: f.text, kind: f.sopKind, count: f._count._all })),
  };
}

export async function getCommsDesk(actor: Actor, want?: "mine" | "all") {
  assertCan(actor, "task.reviewClient");
  const today = todayKey();
  const scope = await deskScope(actor, want, "comms");
  const where = (w: Prisma.TaskWhereInput): Prisma.TaskWhereInput => ({
    AND: [live, scope.clientWhere, w],
  });
  const monthStart = fromDateKey(`${monthKey(today)}-01`);
  const stale = new Date(fromDateKey(addDays(today, -7)).getTime() - 330 * 60_000); // 7 IST days ago

  const [toSend, waiting, ready, publishing, clientSpills, clients] = await Promise.all([
    db.task.findMany({
      where: where({ status: "IN_REVIEW", reviewStage: "CLIENT", sentToClientAt: null }),
      select: ROW,
      orderBy: { updatedAt: "asc" },
      take: 100,
    }),
    db.task.findMany({
      where: where({ status: "IN_REVIEW", reviewStage: "CLIENT", sentToClientAt: { not: null } }),
      select: ROW,
      orderBy: { sentToClientAt: "asc" },
      take: 100,
    }),
    db.task.findMany({
      where: where({ status: "APPROVED", requiresPublishing: true }),
      select: ROW,
      orderBy: [{ publishDate: "asc" }],
      take: 100,
    }),
    db.task.findMany({
      where: where({
        publishDate: fromDateKey(today),
        requiresPublishing: true,
        status: { in: [...OPEN_STATUSES] },
      }),
      select: ROW,
      orderBy: { code: "asc" },
    }),
    db.task.findMany({
      where: where({
        spilloverReason: { in: [...CLIENT_CAUSED] },
        OR: [{ spilledFromMonth: monthKey(today) }, { dueDate: { gte: monthStart } }],
      }),
      select: ROW,
      orderBy: { dueDate: "asc" },
      take: 50,
    }),
    db.client.findMany({
      where: {
        deletedAt: null,
        status: { in: ["ACTIVE", "ONBOARDING"] },
        ...(scope.mine && actor.type === "USER" ? { commsPmId: actor.id } : {}),
      },
      select: {
        id: true,
        code: true,
        name: true,
        logoUrl: true,
        commsPm: { select: PERSON },
        notes: {
          where: { deletedAt: null },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { createdAt: true, channel: true },
        },
      },
    }),
  ]);
  const internallyApproved = await enteredAt(
    toSend.map((t) => t.id),
    ["approve_internal"],
  );

  // Last client touch = latest note in the conversation log or client-facing task step.
  const clientSteps = await db.activityLog.findMany({
    where: {
      entityType: "task",
      action: "task.status_changed",
      createdAt: { gte: stale },
      toStatus: { in: ["IN_REVIEW", "APPROVED", "REVISION"] },
    },
    select: { entityId: true, createdAt: true, data: true },
  });
  const stepTasks = await db.task.findMany({
    where: {
      id: {
        in: clientSteps
          .filter((l) =>
            ["send_to_client", "approve_client", "request_revision_client"].includes(
              (l.data as { transition?: string })?.transition ?? "",
            ),
          )
          .map((l) => l.entityId),
      },
    },
    select: { clientId: true },
  });
  const recentlyTouched = new Set(stepTasks.map((t) => t.clientId));
  const quiet = clients
    .filter((c) => !recentlyTouched.has(c.id) && (!c.notes[0] || c.notes[0].createdAt < stale))
    .map((c) => ({
      ...c,
      lastNote: c.notes[0]?.createdAt ?? null,
      days: c.notes[0] ? daysBetween(istDateKey(c.notes[0].createdAt), today) : null,
    }))
    .sort((a, b) => (b.days ?? 999) - (a.days ?? 999));

  return {
    today,
    scope,
    sendQueue: toSend.map((t) => ({
      ...toRow(t, today),
      approvedAt: internallyApproved.get(t.id) ?? t.updatedAt,
    })),
    waiting: waiting.map((t) => ({
      ...toRow(t, today),
      waitingDays: daysBetween(istDateKey(t.sentToClientAt!), today),
    })),
    readyToSchedule: ready.map((t) => toRow(t, today)),
    todaysPublishes: publishing.map((t) => toRow(t, today)),
    quietClients: quiet,
    clientCausedSpills: clientSpills.map((t) => toRow(t, today)),
  };
}

export function deskTabs(actor: Actor) {
  return {
    execution: can(actor, "task.reviewInternal"),
    comms: can(actor, "task.reviewClient"),
  };
}
