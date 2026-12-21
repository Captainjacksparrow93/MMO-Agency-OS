import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import { daysInMonth, fromDateKey, istDateKey, monthKey, toDateKey, todayKey } from "@/lib/date";
import { CLIENT_CAUSED_REASONS, SPILL_REASON_LABEL } from "@/lib/labels";
import { logActivity } from "../activity";
import type { Actor } from "../actor";
import { notFound } from "../errors";
import { getClientHealth } from "../health/service";
import { PLATFORM_LABELS } from "../task/codes";
import { getTrackers } from "../deliverable/service";

/*
 * Monthly client report (PLAN §7.6): an auto section computed from the work
 * itself, plus a manual section of performance numbers. Saving freezes both
 * into a Report row, so the history shows exactly what was sent.
 */

const num = z.preprocess(
  (v) =>
    v === "" || v === null || v === undefined
      ? undefined
      : Number(String(v).replace(/[,₹\s]/g, "")),
  z.number().min(0).max(1e12).optional(),
);
export const ReportManualSchema = z.object({
  reach: num,
  engagement: num,
  followersGained: num,
  adSpend: num,
  leads: num,
  highlights: z.string().trim().max(3000).optional(),
  nextFocus: z.string().trim().max(3000).optional(),
});
export type ReportManual = z.infer<typeof ReportManualSchema>;

const SaveReportSchema = z.object({
  clientId: z.string().min(1),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  manual: ReportManualSchema,
});

export async function buildReport(actor: Actor, clientId: string, month: string) {
  const client = await db.client.findFirst({
    where: { id: clientId, deletedAt: null },
    select: { id: true, code: true, name: true, logoUrl: true, packageDescription: true },
  });
  if (!client) throw notFound("Client");
  const from = fromDateKey(`${month}-01`);
  const to = fromDateKey(`${month}-${String(daysInMonth(month)).padStart(2, "0")}`);
  const start = new Date(`${month}-01T00:00:00+05:30`);
  const end = new Date(
    `${month}-${String(daysInMonth(month)).padStart(2, "0")}T23:59:59.999+05:30`,
  );
  const [trackers, tasks, health] = await Promise.all([
    getTrackers(actor, { month, clientId }),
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
      orderBy: [{ publishDate: "asc" }, { dueDate: "asc" }],
      select: {
        id: true,
        code: true,
        title: true,
        topic: true,
        kind: true,
        status: true,
        platform: true,
        publishDate: true,
        dueDate: true,
        originalDueDate: true,
        publishedUrl: true,
        spilloverCount: true,
        spilloverReason: true,
        spilloverNote: true,
        spilledFromMonth: true,
        isBillable: true,
        estimatedHours: true,
        requestedBy: true,
        revisionCount: true,
        type: { select: { name: true } },
      },
    }),
    getClientHealth(actor, clientId, month),
  ]);
  const ids = tasks.map((t) => t.id);
  const logs = ids.length
    ? await db.activityLog.findMany({
        where: {
          entityType: "task",
          entityId: { in: ids },
          action: "task.status_changed",
          createdAt: { gte: new Date(start.getTime() - 60 * 86_400_000), lte: end },
        },
        select: { entityId: true, toStatus: true, createdAt: true, data: true },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const tr = (d: unknown) => (d as { transition?: string } | null)?.transition;
  const inRange = (d: Date) => d >= start && d <= end;
  const anchor = (t: (typeof tasks)[number]) => toDateKey(t.publishDate ?? t.dueDate);
  const inMonth = tasks.filter((t) => anchor(t).slice(0, 7) === month);
  const done = inMonth.filter((t) => t.status === "PUBLISHED" || t.status === "COMPLETED");
  const doneAt = new Map<string, Date>();
  for (const l of logs)
    if ((l.toStatus === "PUBLISHED" || l.toStatus === "COMPLETED") && !doneAt.has(l.entityId))
      doneAt.set(l.entityId, l.createdAt);
  const onTime = done.filter((t) => {
    const at = doneAt.get(t.id);
    return at ? istDateKey(at) <= anchor(t) : t.spilloverCount === 0;
  }).length;
  const internalRev = logs.filter(
    (l) => inRange(l.createdAt) && tr(l.data) === "request_revision_internal",
  ).length;
  const clientRev = logs.filter(
    (l) => inRange(l.createdAt) && tr(l.data) === "request_revision_client",
  ).length;
  const tracker = trackers[0];

  return {
    generatedAt: new Date().toISOString(),
    client,
    month,
    plan: tracker
      ? {
          planned: tracker.planned,
          delivered: tracker.delivered,
          pct: tracker.pct,
          status: tracker.status,
          lines: tracker.lines.map((l) => ({
            label: l.label,
            planned: l.planned,
            delivered: Math.min(l.published, l.planned),
            spilled: l.spilled,
          })),
        }
      : null,
    published: done
      .filter((t) => t.publishedUrl)
      .map((t) => ({
        code: t.code,
        title: t.topic || t.title,
        type: t.type.name,
        platform: t.platform ? PLATFORM_LABELS[t.platform] : null,
        date: anchor(t),
        url: t.publishedUrl!,
      })),
    delivered: done.length,
    onTime: {
      done: done.length,
      onTime,
      pct: done.length ? Math.round((onTime / done.length) * 100) : null,
    },
    revisions: {
      internal: internalRev || inMonth.reduce((a, t) => a + (t.revisionCount > 0 ? 1 : 0), 0),
      client: clientRev,
      fromAuditLog: logs.length > 0,
    },
    spillovers: tasks
      .filter((t) => t.spilledFromMonth === month)
      .map((t) => ({
        code: t.code,
        title: t.topic || t.title,
        reason: t.spilloverReason ? SPILL_REASON_LABEL[t.spilloverReason] : "Not yet rescheduled",
        clientCaused: !!t.spilloverReason && CLIENT_CAUSED_REASONS.has(t.spilloverReason),
        note: t.spilloverNote,
        from: t.originalDueDate ? toDateKey(t.originalDueDate) : null,
        to: toDateKey(t.dueDate),
      })),
    adhoc: inMonth
      .filter((t) => t.kind === "ADHOC")
      .map((t) => ({
        code: t.code,
        title: t.topic || t.title,
        billable: !!t.isBillable,
        hours: t.estimatedHours ? Number(t.estimatedHours) : null,
        status: t.status,
        requestedBy: t.requestedBy,
      })),
    health: { score: health.score, band: health.band },
  };
}
export type AutoReport = Awaited<ReturnType<typeof buildReport>>;
export type SavedReportData = { auto: AutoReport; manual: ReportManual; version: number };

export async function saveReport(actor: Actor, raw: unknown) {
  assertCan(actor, "report.manage");
  const input = SaveReportSchema.parse(raw);
  const auto = await buildReport(actor, input.clientId, input.month);
  const version =
    (await db.report.count({ where: { clientId: input.clientId, month: input.month } })) + 1;
  const data: SavedReportData = { auto, manual: input.manual, version };
  const report = await db.report.create({
    data: {
      clientId: input.clientId,
      month: input.month,
      data: data as unknown as Prisma.InputJsonValue,
      createdById: actor.type === "USER" ? actor.id : null,
    },
  });
  await logActivity(db, actor, {
    entityType: "report",
    entityId: report.id,
    action: "report.saved",
    data: { clientId: input.clientId, month: input.month, version },
  });
  return { id: report.id, version };
}

/** Live report (auto now + last saved manual numbers) or a saved version. */
export async function getReportView(actor: Actor, code: string, month: string, versionId?: string) {
  assertCan(actor, "report.view");
  const client = await db.client.findFirst({
    where: { code: code.toUpperCase(), deletedAt: null },
    select: { id: true },
  });
  if (!client) throw notFound("Client");
  const versions = await db.report.findMany({
    where: { clientId: client.id, month },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, data: true, createdBy: { select: { name: true } } },
  });
  if (versionId) {
    const v = versions.find((x) => x.id === versionId);
    if (!v) throw notFound("Report version");
    const d = v.data as unknown as SavedReportData;
    return {
      mode: "saved" as const,
      auto: d.auto,
      manual: d.manual,
      version: d.version,
      savedAt: v.createdAt,
      savedBy: v.createdBy?.name ?? null,
      versions,
    };
  }
  const auto = await buildReport(actor, client.id, month);
  const last = versions[0] ? (versions[0].data as unknown as SavedReportData) : null;
  return {
    mode: "live" as const,
    auto,
    manual: last?.manual ?? {},
    version: null,
    savedAt: null,
    savedBy: null,
    versions,
  };
}

/** Saved reports across clients, newest first (Reports index). */
export async function listSavedReports(actor: Actor, take = 30) {
  assertCan(actor, "report.view");
  const rows = await db.report.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      month: true,
      createdAt: true,
      data: true,
      client: { select: { code: true, name: true, logoUrl: true } },
      createdBy: { select: { name: true } },
    },
  });
  return rows.map((r) => ({ ...r, version: (r.data as unknown as SavedReportData).version }));
}

export const defaultReportMonth = () => {
  // Reports are usually written for the month that just ended.
  const t = todayKey();
  const m = monthKey(t);
  return Number(t.slice(8)) <= 10
    ? (() => {
        const d = new Date(`${m}-01T00:00:00Z`);
        d.setUTCMonth(d.getUTCMonth() - 1);
        return d.toISOString().slice(0, 7);
      })()
    : m;
};

export async function listClientReports(actor: Actor, clientId: string) {
  assertCan(actor, "report.view");
  return db.report.findMany({
    where: { clientId },
    orderBy: { createdAt: "desc" },
    take: 24,
    select: { id: true, month: true, createdAt: true, createdBy: { select: { name: true } } },
  });
}
