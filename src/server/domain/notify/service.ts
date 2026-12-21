import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { emitEvent } from "@/server/events/emit";
import type { OutboxEvent } from "@/server/events/dispatcher";
import { env } from "@/lib/env";
import { formatDate, fromDateKey, todayKey, toDateKey } from "@/lib/date";
import { systemActor, type Actor } from "../actor";
import { forbidden } from "../errors";
import { OPEN_STATUSES } from "../task/status";
import { notificationsFor, parsePrefs, wants, DEFAULT_PREFS, type NotifyPrefs } from "./rules";

const abs = (path: string | null | undefined) =>
  path ? `${env().APP_URL?.replace(/\/$/, "") ?? ""}${path}` : null;
const contact = (u: {
  name: string;
  email: string;
  phone: string | null;
  notifyPrefs: unknown;
}) => {
  const p = parsePrefs(u.notifyPrefs);
  return {
    name: u.name,
    email: u.email,
    phone: u.phone,
    channels: { email: p.channels.email, whatsapp: p.channels.whatsapp && !!u.phone },
  };
};

/** Dispatcher handler: domain event → in-app notifications (+ forward to n8n per preferences). */
export async function notifyFromEvent(event: OutboxEvent) {
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const taskId = payload.taskId as string | undefined;
  if (!taskId) return;
  const task = await db.task.findUnique({
    where: { id: taskId },
    select: {
      code: true,
      title: true,
      assigneeId: true,
      client: { select: { executionPmId: true, commsPmId: true } },
    },
  });
  if (!task) return;
  const pms = await db.user.findMany({
    where: {
      isActive: true,
      deletedAt: null,
      roles: { hasSome: ["PM_EXECUTION", "PM_CLIENT_COMMS"] },
    },
    select: { id: true, roles: true },
  });
  const drafts = notificationsFor({
    type: event.type,
    actorId: event.actorId,
    payload,
    task: {
      code: task.code,
      title: task.title,
      assigneeId: task.assigneeId,
      executionPmId: task.client.executionPmId,
      commsPmId: task.client.commsPmId,
    },
    executionPms: pms.filter((p) => p.roles.includes("PM_EXECUTION")).map((p) => p.id),
    commsPms: pms.filter((p) => p.roles.includes("PM_CLIENT_COMMS")).map((p) => p.id),
  });
  if (!drafts.length) return;
  const users = await db.user.findMany({
    where: { id: { in: drafts.map((d) => d.userId) }, isActive: true, deletedAt: null },
  });
  for (const d of drafts) {
    const u = users.find((x) => x.id === d.userId);
    if (!u) continue;
    // Unique (userId, eventId, type) makes retries harmless.
    const existing = await db.notification.findFirst({
      where: { userId: u.id, eventId: event.id, type: d.kind },
    });
    if (existing) continue;
    const n = await db.notification.create({
      data: {
        userId: u.id,
        type: d.kind,
        title: d.title,
        body: d.body,
        href: d.href,
        taskId,
        eventId: event.id,
      },
    });
    if (wants(parsePrefs(u.notifyPrefs), d.kind))
      await emitEvent(db, systemActor("notify"), "notification.created", {
        notificationId: n.id,
        userId: u.id,
        kind: d.kind,
        title: d.title,
        body: d.body ?? null,
        url: abs(d.href),
        recipient: contact(u),
      });
  }
}

export async function listNotifications(actor: Actor) {
  if (actor.type !== "USER") throw forbidden();
  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.notification.count({ where: { userId: actor.id, readAt: null } }),
  ]);
  return { items, unread };
}

export async function markNotificationsRead(actor: Actor, ids: string[] | "all") {
  if (actor.type !== "USER") throw forbidden();
  await db.notification.updateMany({
    where: {
      userId: actor.id,
      readAt: null,
      ...(ids === "all" ? {} : { id: { in: ids.slice(0, 100) } }),
    },
    data: { readAt: new Date() },
  });
}

const PrefsSchema = z.object({
  phone: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z
      .string()
      .trim()
      .regex(/^\+?[\d\s-]{8,20}$/, "Use a number like +91 98250 00000")
      .nullable(),
  ),
  prefs: z.object({
    kinds: z.record(z.string(), z.boolean()),
    digest: z.boolean(),
    channels: z.object({ email: z.boolean(), whatsapp: z.boolean() }),
  }),
});

export async function getMyNotifySettings(actor: Actor) {
  if (actor.type !== "USER") throw forbidden();
  const u = await db.user.findUniqueOrThrow({
    where: { id: actor.id },
    select: { phone: true, notifyPrefs: true },
  });
  return { phone: u.phone, prefs: parsePrefs(u.notifyPrefs) };
}

export async function saveMyNotifySettings(actor: Actor, raw: unknown) {
  if (actor.type !== "USER") throw forbidden();
  const input = PrefsSchema.parse(raw);
  const prefs: NotifyPrefs = parsePrefs({
    ...input.prefs,
    kinds: { ...DEFAULT_PREFS.kinds, ...input.prefs.kinds },
  });
  await db.user.update({
    where: { id: actor.id },
    data: { phone: input.phone, notifyPrefs: prefs as unknown as Prisma.InputJsonValue },
  });
}

/**
 * Daily digest + nudges (PLAN Phase 5): one message per person with what's due
 * today, what's overdue, what's waiting on them and checklists to update.
 * In-app always; forwarded to n8n (`notification.digest`) when they opted in.
 */
export async function runDailyDigest(today = todayKey()) {
  const users = await db.user.findMany({ where: { isActive: true, deletedAt: null } });
  const open = { deletedAt: null, cancelledAt: null, status: { in: [...OPEN_STATUSES] } };
  const sel = { code: true, title: true, dueDate: true } as const;
  let created = 0;
  let forwarded = 0;
  for (const u of users) {
    const isExec = u.roles.includes("PM_EXECUTION") || u.roles.includes("ADMIN");
    const isComms = u.roles.includes("PM_CLIENT_COMMS") || u.roles.includes("ADMIN");
    const [dueToday, overdue, sop, reviews, toSend] = await Promise.all([
      db.task.findMany({
        where: { ...open, assigneeId: u.id, dueDate: fromDateKey(today) },
        select: sel,
        take: 20,
      }),
      db.task.findMany({
        where: { ...open, assigneeId: u.id, dueDate: { lt: fromDateKey(today) } },
        select: sel,
        orderBy: { dueDate: "asc" },
        take: 20,
      }),
      db.task.findMany({
        where: { ...open, assigneeId: u.id, sopOutdated: true },
        select: sel,
        take: 10,
      }),
      isExec
        ? db.task.findMany({
            where: {
              ...open,
              status: "IN_REVIEW",
              reviewStage: "INTERNAL",
              client: u.roles.includes("ADMIN")
                ? {}
                : { OR: [{ executionPmId: u.id }, { executionPmId: null }] },
            },
            select: sel,
            take: 20,
          })
        : Promise.resolve([]),
      isComms
        ? db.task.findMany({
            where: {
              ...open,
              status: "IN_REVIEW",
              reviewStage: "CLIENT",
              sentToClientAt: null,
              client: u.roles.includes("ADMIN")
                ? {}
                : { OR: [{ commsPmId: u.id }, { commsPmId: null }] },
            },
            select: sel,
            take: 20,
          })
        : Promise.resolve([]),
    ]);
    const item = (t: { code: string; title: string; dueDate: Date }) => ({
      code: t.code,
      title: t.title,
      url: abs(`/tasks/${t.code}`) ?? `/tasks/${t.code}`,
      due: toDateKey(t.dueDate),
    });
    const sections = [
      { title: "Due today", items: dueToday.map(item) },
      { title: "Overdue", items: overdue.map(item) },
      { title: "Waiting for your review", items: reviews.map(item) },
      { title: "Ready to send to the client", items: toSend.map(item) },
      { title: "SOP updated — pull latest", items: sop.map(item) },
    ].filter((s) => s.items.length);
    if (!sections.length) continue;
    const first = u.name.split(" ")[0];
    const text = [
      `Good morning ${first}! Your Monk OS for ${formatDate(today)}:`,
      ...sections.map(
        (s) =>
          `• ${s.title}: ${s.items.length} (${s.items
            .slice(0, 3)
            .map((i) => i.code)
            .join(", ")}${s.items.length > 3 ? "…" : ""})`,
      ),
    ].join("\n");
    const eventId = `digest:${today}`;
    const exists = await db.notification.findFirst({
      where: { userId: u.id, eventId, type: "digest" },
    });
    if (exists) continue; // already sent today (cron re-run)
    await db.notification.create({
      data: {
        userId: u.id,
        type: "digest",
        title: `Your day: ${sections.map((s) => `${s.items.length} ${s.title.toLowerCase()}`).join(" · ")}`,
        body: text,
        href: "/tasks",
        eventId,
      },
    });
    created++;
    if (wants(parsePrefs(u.notifyPrefs), "digest")) {
      await emitEvent(db, systemActor("digest"), "notification.digest", {
        userId: u.id,
        date: today,
        recipient: contact(u),
        text,
        sections,
      });
      forwarded++;
    }
  }
  return { created, forwarded };
}

export async function unreadCount(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}
