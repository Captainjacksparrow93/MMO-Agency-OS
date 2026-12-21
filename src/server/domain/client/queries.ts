import "server-only";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import { daysInMonth, fromDateKey, monthKey, todayKey, toDateKey } from "@/lib/date";
import type { Actor } from "../actor";
import { notFound } from "../errors";
import { OPEN_STATUSES } from "../task/status";

const PM_SELECT = { id: true, name: true, colour: true, avatarUrl: true } as const;

function monthBounds(today: string) {
  const m = monthKey(today);
  return {
    month: m,
    from: fromDateKey(`${m}-01`),
    to: fromDateKey(`${m}-${String(daysInMonth(m)).padStart(2, "0")}`),
  };
}

export type ClientRow = Awaited<ReturnType<typeof listClients>>[number];

/** Clients list with this month's numbers (PLAN §7.3). A handful of grouped queries, no N+1. */
export async function listClients(actor: Actor, opts: { includeArchived?: boolean } = {}) {
  assertCan(actor, "client.view");
  const today = todayKey();
  const { month, from, to } = monthBounds(today);
  const live = { deletedAt: null, cancelledAt: null };

  const [clients, byStatus, overdue, spilled, nextPublish, plans, delivered] = await Promise.all([
    db.client.findMany({
      where: opts.includeArchived ? {} : { deletedAt: null },
      orderBy: { name: "asc" },
      include: { executionPm: { select: PM_SELECT }, commsPm: { select: PM_SELECT } },
    }),
    db.task.groupBy({
      by: ["clientId", "status"],
      where: { ...live, dueDate: { gte: from, lte: to } },
      _count: { _all: true },
    }),
    db.task.groupBy({
      by: ["clientId"],
      where: { ...live, status: { in: [...OPEN_STATUSES] }, dueDate: { lt: fromDateKey(today) } },
      _count: { _all: true },
    }),
    db.task.groupBy({
      by: ["clientId"],
      where: { ...live, spilledFromMonth: month },
      _count: { _all: true },
    }),
    db.task.groupBy({
      by: ["clientId"],
      where: {
        ...live,
        status: { in: [...OPEN_STATUSES] },
        publishDate: { gte: fromDateKey(today) },
      },
      _min: { publishDate: true },
    }),
    db.deliverablePlan.findMany({
      where: { month },
      select: { clientId: true, lines: { select: { quantity: true } } },
    }),
    db.task.groupBy({
      by: ["clientId"],
      where: {
        ...live,
        deliverableLine: { plan: { month } },
        status: { in: ["PUBLISHED", "COMPLETED"] },
      },
      _count: { _all: true },
    }),
  ]);

  const count = <T extends { clientId: string; _count: { _all: number } }>(rows: T[], id: string) =>
    rows.find((r) => r.clientId === id)?._count._all ?? 0;

  return clients.map((c) => {
    const mine = byStatus.filter((g) => g.clientId === c.id);
    const sum = (pred: (s: string) => boolean) =>
      mine.filter((g) => pred(g.status)).reduce((a, g) => a + g._count._all, 0);
    const planned =
      plans.find((p) => p.clientId === c.id)?.lines.reduce((a, l) => a + l.quantity, 0) ?? 0;
    const done = count(delivered, c.id);
    const np = nextPublish.find((n) => n.clientId === c.id)?._min.publishDate;
    return {
      id: c.id,
      code: c.code,
      name: c.name,
      logoUrl: c.logoUrl,
      industry: c.industry,
      status: c.status,
      archived: !!c.deletedAt,
      packageDescription: c.packageDescription,
      executionPm: c.executionPm,
      commsPm: c.commsPm,
      month,
      total: sum(() => true),
      pending: sum((s) => s !== "COMPLETED" && s !== "PUBLISHED"),
      revision: sum((s) => s === "REVISION"),
      overdue: count(overdue, c.id),
      spilled: count(spilled, c.id),
      planned,
      delivered: done,
      deliverablesPct: planned ? Math.min(100, Math.round((done / planned) * 100)) : null,
      nextPublish: np ? toDateKey(np) : null,
    };
  });
}

export async function getClientByCode(actor: Actor, code: string) {
  assertCan(actor, "client.view");
  const client = await db.client.findFirst({
    where: { code: code.toUpperCase(), deletedAt: null },
    include: { executionPm: { select: PM_SELECT }, commsPm: { select: PM_SELECT } },
  });
  if (!client) throw notFound("Client");
  return client;
}

/** Active Client Instructions for the highlighted panel (editing ships in Phase 2). */
export async function getClientInstructions(clientId: string) {
  return db.sop.findMany({
    where: { kind: "CLIENT", clientId, isActive: true, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      title: true,
      taskTypes: true,
      platforms: true,
      items: {
        where: { isActive: true, phase: "SUBMIT" },
        orderBy: { order: "asc" },
        select: { id: true, text: true, isRequired: true },
      },
    },
  });
}

export async function getClientNotesAndActivity(actor: Actor, clientId: string) {
  assertCan(actor, "client.view");
  const [notes, activity] = await Promise.all([
    db.clientNote.findMany({
      where: { clientId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { author: { select: PM_SELECT } },
    }),
    db.activityLog.findMany({
      where: { entityType: "client", entityId: clientId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);
  return { notes, activity };
}

/** People who can be picked as PMs on a client. */
export async function listPmCandidates() {
  const users = await db.user.findMany({
    where: { isActive: true, deletedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true, roles: true },
  });
  return {
    execution: users.filter((u) => u.roles.includes("PM_EXECUTION") || u.roles.includes("ADMIN")),
    comms: users.filter((u) => u.roles.includes("PM_CLIENT_COMMS") || u.roles.includes("ADMIN")),
  };
}
