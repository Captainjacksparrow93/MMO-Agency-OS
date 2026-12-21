import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import { emitEvent } from "@/server/events/emit";
import { daysInMonth, fromDateKey, istDateKey, monthKey, toDateKey, todayKey } from "@/lib/date";
import { CLIENT_CAUSED_REASONS } from "@/lib/labels";
import { logActivity } from "../activity";
import { systemActor, type Actor } from "../actor";
import { invalid, notFound } from "../errors";
import { getSetting } from "../settings";
import { monthElapsed, prevMonth } from "../deliverable/schedule";
import { OPEN_STATUSES } from "../task/status";
import {
  DEFAULT_WEIGHTS,
  healthBand,
  healthFactors,
  healthScore,
  HEALTH_FLAGS,
  type Factor,
  type HealthFlag,
  type HealthInputs,
  type HealthWeights,
} from "./score";

/** Stored score when a month has no data at all (score column is NOT NULL). */
export const NO_DATA = -1;

export async function getHealthConfig() {
  const [weights, thresholds] = await Promise.all([
    getSetting<HealthWeights>("health.weights", DEFAULT_WEIGHTS),
    getSetting<{ green: number; amber: number }>("health.thresholds", { green: 80, amber: 60 }),
  ]);
  return { weights: { ...DEFAULT_WEIGHTS, ...weights }, thresholds };
}

/** IST month bounds as UTC instants (for timestamp columns). */
function monthInstants(month: string) {
  const start = new Date(`${month}-01T00:00:00+05:30`);
  const end = new Date(
    `${month}-${String(daysInMonth(month)).padStart(2, "0")}T23:59:59.999+05:30`,
  );
  return { start, end };
}

/** Everything the score needs for one client and month. */
export async function healthInputs(
  clientId: string,
  month: string,
  manualRating: number | null,
): Promise<HealthInputs> {
  const today = todayKey();
  const from = fromDateKey(`${month}-01`);
  const to = fromDateKey(`${month}-${String(daysInMonth(month)).padStart(2, "0")}`);
  const { start, end } = monthInstants(month);
  const [tasks, lines, logs] = await Promise.all([
    db.task.findMany({
      where: {
        clientId,
        deletedAt: null,
        cancelledAt: null,
        OR: [
          { publishDate: { gte: from, lte: to } },
          { publishDate: null, dueDate: { gte: from, lte: to } },
          { spilledFromMonth: month },
        ],
      },
      select: {
        id: true,
        status: true,
        dueDate: true,
        publishDate: true,
        reviewStage: true,
        revisionCount: true,
        spilloverCount: true,
        spilloverReason: true,
        spilledFromMonth: true,
      },
    }),
    db.deliverableLine.findMany({
      where: { plan: { clientId, month } },
      select: {
        quantity: true,
        tasks: {
          where: { cancelledAt: null, deletedAt: null, status: { in: ["PUBLISHED", "COMPLETED"] } },
          select: { id: true },
        },
      },
    }),
    db.activityLog.findMany({
      where: {
        entityType: "task",
        action: "task.status_changed",
        createdAt: { gte: new Date(start.getTime() - 90 * 86_400_000), lte: end },
        entityId: {
          in: (await db.task.findMany({ where: { clientId }, select: { id: true } })).map(
            (t) => t.id,
          ),
        },
      },
      orderBy: { createdAt: "asc" },
      select: { entityId: true, toStatus: true, createdAt: true, data: true },
    }),
  ]);

  const anchor = (t: (typeof tasks)[number]) => toDateKey(t.publishDate ?? t.dueDate);
  const inMonth = tasks.filter((t) => anchor(t).slice(0, 7) === month);
  const isOpen = (s: string) => (OPEN_STATUSES as readonly string[]).includes(s);
  const doneAt = new Map<string, Date>();
  for (const l of logs)
    if ((l.toStatus === "PUBLISHED" || l.toStatus === "COMPLETED") && !doneAt.has(l.entityId))
      doneAt.set(l.entityId, l.createdAt);

  const done = inMonth.filter((t) => t.status === "PUBLISHED" || t.status === "COMPLETED");
  const doneOnTime = done.filter((t) => {
    const at = doneAt.get(t.id);
    // Older data has no audit trail: treat it as on time unless it spilled.
    return at ? istDateKey(at) <= anchor(t) : t.spilloverCount === 0;
  }).length;
  const openTasks = inMonth.filter((t) => isOpen(t.status));
  const lateOpen = openTasks.filter((t) => anchor(t) < today).length;
  const overdue = openTasks.filter((t) => toDateKey(t.dueDate) < today).length;

  // Client review rounds in the month, from the audit log.
  const tr = (l: (typeof logs)[number]) => (l.data as { transition?: string } | null)?.transition;
  const monthLogs = logs.filter((l) => l.createdAt >= start);
  let sent = monthLogs.filter((l) => tr(l) === "send_to_client").length;
  let clientRevisions = monthLogs.filter((l) => tr(l) === "request_revision_client").length;
  const turnaroundDays: number[] = [];
  for (const l of monthLogs) {
    if (tr(l) !== "approve_client" && tr(l) !== "request_revision_client") continue;
    const sentLog = logs
      .filter(
        (x) =>
          x.entityId === l.entityId && tr(x) === "send_to_client" && x.createdAt <= l.createdAt,
      )
      .at(-1);
    if (sentLog)
      turnaroundDays.push((l.createdAt.getTime() - sentLog.createdAt.getTime()) / 86_400_000);
  }
  if (!sent) {
    // No audit trail yet (older data): approximate from where tasks are.
    const reachedClient = inMonth.filter(
      (t) =>
        t.reviewStage === "CLIENT" ||
        ["APPROVED", "SCHEDULED", "PUBLISHED", "COMPLETED"].includes(t.status),
    );
    sent = reachedClient.length;
    clientRevisions = Math.min(sent, inMonth.filter((t) => t.revisionCount > 1).length);
  }

  const spilled = tasks.filter((t) => t.spilledFromMonth === month);
  const spillsClient = spilled.filter(
    (t) => t.spilloverReason && CLIENT_CAUSED_REASONS.has(t.spilloverReason),
  ).length;

  const planned = lines.reduce((a, l) => a + l.quantity, 0);
  const delivered = lines.reduce((a, l) => a + Math.min(l.quantity, l.tasks.length), 0);
  return {
    done: done.length,
    doneOnTime,
    lateOpen,
    planned,
    delivered,
    elapsed: monthElapsed(month, today),
    open: openTasks.length,
    overdue,
    sentToClient: sent,
    clientRevisions,
    turnaroundDays,
    spillsClient,
    spillsAgency: spilled.length - spillsClient,
    totalTasks: inMonth.length,
    manualRating,
  };
}

export type HealthBreakdown = {
  factors: Factor[];
  inputs: HealthInputs;
  weights: HealthWeights;
  computedAt: string;
};

/** Recompute and store one client's score for a month. Emits client.health_changed when it moves. */
export async function recalcHealth(
  clientId: string,
  month: string,
  actor: Actor = systemActor("health"),
) {
  const existing = await db.clientHealthSnapshot.findUnique({
    where: { clientId_month: { clientId, month } },
  });
  const { weights } = await getHealthConfig();
  const inputs = await healthInputs(clientId, month, existing?.manualRating ?? null);
  const factors = healthFactors(inputs, weights);
  const score = healthScore(factors) ?? NO_DATA;
  const breakdown: HealthBreakdown = {
    factors,
    inputs,
    weights,
    computedAt: new Date().toISOString(),
  };
  const snap = await db.clientHealthSnapshot.upsert({
    where: { clientId_month: { clientId, month } },
    create: { clientId, month, score, breakdown: breakdown as unknown as Prisma.InputJsonValue },
    update: { score, breakdown: breakdown as unknown as Prisma.InputJsonValue },
  });
  if (existing?.score !== score) {
    await emitEvent(db, actor, "client.health_changed", {
      clientId,
      month,
      score,
      previous: existing?.score,
    });
  }
  return snap;
}

const ManualSchema = z.object({
  clientId: z.string().min(1),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  manualRating: z.number().int().min(1).max(5).nullable(),
  flags: z.array(z.enum(Object.keys(HEALTH_FLAGS) as [HealthFlag, ...HealthFlag[]])).max(5),
});

/** PM's monthly relationship rating (1–5) and manual flags. */
export async function setHealthManual(actor: Actor, raw: unknown) {
  assertCan(actor, "health.rate");
  const input = ManualSchema.parse(raw);
  const client = await db.client.findFirst({
    where: { id: input.clientId, deletedAt: null },
    select: { id: true },
  });
  if (!client) throw notFound("Client");
  await db.clientHealthSnapshot.upsert({
    where: { clientId_month: { clientId: client.id, month: input.month } },
    create: {
      clientId: client.id,
      month: input.month,
      score: NO_DATA,
      breakdown: {},
      manualRating: input.manualRating,
      flags: input.flags,
    },
    update: { manualRating: input.manualRating, flags: input.flags },
  });
  await logActivity(db, actor, {
    entityType: "client",
    entityId: client.id,
    action: "client.health_rated",
    data: { month: input.month, manualRating: input.manualRating, flags: input.flags },
  });
  return recalcHealth(client.id, input.month, actor);
}

/* ───────────────────────── queries ───────────────────────── */

const STALE_MS = 60 * 60 * 1000;

function isStale(s: { updatedAt: Date } | null) {
  return !s || Date.now() - s.updatedAt.getTime() > STALE_MS;
}

export type HealthRow = Awaited<ReturnType<typeof getHealthOverview>>["clients"][number];

/** All clients for a month, worst first, with a 6-month trend. Fills missing/stale snapshots. */
export async function getHealthOverview(actor: Actor, month = monthKey(todayKey())) {
  assertCan(actor, "health.view");
  const { thresholds } = await getHealthConfig();
  const clients = await db.client.findMany({
    where: { deletedAt: null, status: { not: "CHURNED" } },
    select: {
      id: true,
      code: true,
      name: true,
      logoUrl: true,
      commsPmId: true,
      executionPmId: true,
    },
    orderBy: { name: "asc" },
  });
  const months = [month];
  while (months.length < 6) months.unshift(prevMonth(months[0]!));
  const snaps = await db.clientHealthSnapshot.findMany({
    where: { clientId: { in: clients.map((c) => c.id) }, month: { in: months } },
  });
  // Keep the current month fresh; fill gaps in history once.
  for (const c of clients) {
    for (const m of months) {
      const s = snaps.find((x) => x.clientId === c.id && x.month === m);
      if (!s || (m === month && isStale(s))) {
        const fresh = await recalcHealth(c.id, m);
        const i = snaps.findIndex((x) => x.id === fresh.id);
        if (i >= 0) snaps[i] = fresh;
        else snaps.push(fresh);
      }
    }
  }
  const rows = clients.map((c) => {
    const cur = snaps.find((s) => s.clientId === c.id && s.month === month)!;
    const score = cur.score === NO_DATA ? null : cur.score;
    const b = cur.breakdown as unknown as HealthBreakdown;
    return {
      client: c,
      score,
      band: healthBand(score, thresholds),
      flags: cur.flags as HealthFlag[],
      manualRating: cur.manualRating,
      factors: b.factors ?? [],
      trend: months.map((m) => {
        const s = snaps.find((x) => x.clientId === c.id && x.month === m);
        return { month: m, score: s && s.score !== NO_DATA ? s.score : null };
      }),
    };
  });
  rows.sort((a, b) => (a.score ?? 101) - (b.score ?? 101) || b.flags.length - a.flags.length);
  return { month, thresholds, clients: rows };
}

export async function getClientHealth(
  actor: Actor,
  clientId: string,
  month = monthKey(todayKey()),
) {
  assertCan(actor, "health.view");
  const { thresholds } = await getHealthConfig();
  let cur = await db.clientHealthSnapshot.findUnique({
    where: { clientId_month: { clientId, month } },
  });
  if (isStale(cur)) cur = await recalcHealth(clientId, month);
  const history = await db.clientHealthSnapshot.findMany({
    where: { clientId },
    orderBy: { month: "asc" },
    take: 24,
  });
  const score = cur!.score === NO_DATA ? null : cur!.score;
  return {
    month,
    thresholds,
    score,
    band: healthBand(score, thresholds),
    manualRating: cur!.manualRating,
    flags: cur!.flags as HealthFlag[],
    breakdown: cur!.breakdown as unknown as HealthBreakdown,
    history: history.map((h) => ({
      month: h.month,
      score: h.score === NO_DATA ? null : h.score,
      flags: h.flags,
    })),
  };
}

/** Latest score per client (clients list badge). */
export async function latestScores(month = monthKey(todayKey())) {
  const { thresholds } = await getHealthConfig();
  const snaps = await db.clientHealthSnapshot.findMany({
    where: { month },
    select: { clientId: true, score: true, flags: true },
  });
  return new Map(
    snaps.map((s) => {
      const score = s.score === NO_DATA ? null : s.score;
      return [s.clientId, { score, band: healthBand(score, thresholds), flags: s.flags }];
    }),
  );
}

/** Daily job: refresh every active client's current month and backfill missing history. */
export async function runDailyHealth(today = todayKey()) {
  const month = monthKey(today);
  const clients = await db.client.findMany({
    where: { deletedAt: null, status: { not: "CHURNED" } },
    select: { id: true },
  });
  let refreshed = 0;
  for (const c of clients) {
    await recalcHealth(c.id, month);
    refreshed++;
    let m = month;
    for (let i = 0; i < 5; i++) {
      m = prevMonth(m);
      const has = await db.clientHealthSnapshot.findUnique({
        where: { clientId_month: { clientId: c.id, month: m } },
        select: { id: true },
      });
      if (!has) {
        await recalcHealth(c.id, m);
        refreshed++;
      }
    }
  }
  return { refreshed };
}

const ConfigSchema = z.object({
  weights: z.object(
    Object.fromEntries(
      Object.keys(DEFAULT_WEIGHTS).map((k) => [k, z.coerce.number().int().min(0).max(100)]),
    ) as Record<keyof HealthWeights, z.ZodCoercedNumber>,
  ),
  thresholds: z
    .object({
      green: z.coerce.number().int().min(1).max(100),
      amber: z.coerce.number().int().min(0).max(99),
    })
    .refine((t) => t.amber < t.green, { message: "Amber must be below green" }),
});

/** Admin: health weights and bands (Settings). Every client is recalculated for this month. */
export async function saveHealthConfig(actor: Actor, raw: unknown) {
  assertCan(actor, "settings.manage");
  const input = ConfigSchema.parse(raw);
  const total = Object.values(input.weights).reduce((a, b) => a + Number(b), 0);
  if (total <= 0) throw invalid("At least one weight must be above zero.");
  await db.$transaction([
    db.setting.upsert({
      where: { key: "health.weights" },
      create: { key: "health.weights", value: input.weights },
      update: { value: input.weights },
    }),
    db.setting.upsert({
      where: { key: "health.thresholds" },
      create: { key: "health.thresholds", value: input.thresholds },
      update: { value: input.thresholds },
    }),
  ]);
  await logActivity(db, actor, {
    entityType: "setting",
    entityId: "health",
    action: "settings.health_updated",
    data: input,
  });
  const month = monthKey(todayKey());
  const clients = await db.client.findMany({
    where: { deletedAt: null, status: { not: "CHURNED" } },
    select: { id: true },
  });
  for (const c of clients) await recalcHealth(c.id, month, actor);
  return { total };
}

/** Amber, red or flagged clients for the Command Center, worst first. */
export async function clientsNeedingAttention(actor: Actor) {
  assertCan(actor, "health.view");
  const [scores, clients] = await Promise.all([
    latestScores(),
    db.client.findMany({
      where: { deletedAt: null, status: { not: "CHURNED" } },
      select: { id: true, code: true, name: true },
    }),
  ]);
  return clients
    .map((c) => ({
      ...c,
      ...(scores.get(c.id) ?? { score: null, band: null, flags: [] as string[] }),
    }))
    .filter((c) => c.band === "amber" || c.band === "red" || c.flags.length > 0)
    .sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
}
