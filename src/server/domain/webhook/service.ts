import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import { env } from "@/lib/env";
import type { OutboxEvent } from "@/server/events/dispatcher";
import { logActivity } from "../activity";
import type { Actor } from "../actor";
import { invalid, notFound } from "../errors";
import { matchesEvent, newSecret, signBody } from "./sign";

/*
 * Outbound webhooks (PLAN §11.6). Every outbox event is POSTed to the active
 * webhooks that subscribe to it, signed with the webhook's secret. A failed
 * delivery fails the event so the dispatcher retries it later; webhooks that
 * already got it are skipped, so receivers see each event once per success.
 */

const TIMEOUT_MS = 8000;

function checkUrl(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw invalid("That isn't a valid URL.", {
      url: "Use a full URL like https://n8n.example.com/webhook/…",
    });
  }
  const prod = env().NODE_ENV === "production" && env().WEBHOOK_ALLOW_PRIVATE !== "1";
  if (u.protocol !== "https:" && !(u.protocol === "http:" && !prod))
    throw invalid("Webhooks must use https.", { url: "Use https://" });
  if (
    prod &&
    /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|0\.0\.0\.0)/.test(
      u.hostname,
    )
  )
    throw invalid("Webhooks can't point at private addresses.", { url: "Use a public host" });
  return u.toString();
}

const SaveSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2, "Name it").max(80),
  url: z.string().trim().min(8).max(1000),
  events: z
    .array(z.string().regex(/^(\*|[a-z_]+\.(\*|[a-z_]+))$/, "Event like task.created, task.* or *"))
    .min(1, "Pick at least one event"),
  isActive: z.boolean(),
});

export async function listWebhooks(actor: Actor) {
  assertCan(actor, "settings.manage");
  return db.webhook.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "asc" },
    include: { deliveries: { orderBy: { createdAt: "desc" }, take: 8 } },
  });
}

export async function saveWebhook(actor: Actor, raw: unknown) {
  assertCan(actor, "settings.manage");
  const input = SaveSchema.parse(raw);
  const url = checkUrl(input.url);
  if (input.id) {
    const w = await db.webhook.findFirst({ where: { id: input.id, deletedAt: null } });
    if (!w) throw notFound("Webhook");
    await db.webhook.update({
      where: { id: w.id },
      data: {
        name: input.name,
        url,
        events: input.events,
        isActive: input.isActive,
        ...(input.isActive && !w.isActive ? { consecutiveFailures: 0 } : {}),
      },
    });
    await logActivity(db, actor, {
      entityType: "setting",
      entityId: `webhook:${w.id}`,
      action: "webhook.updated",
      data: { url, events: input.events, isActive: input.isActive },
    });
    return { id: w.id, secret: null as string | null };
  }
  const secret = newSecret();
  const w = await db.webhook.create({
    data: { name: input.name, url, events: input.events, isActive: input.isActive, secret },
  });
  await logActivity(db, actor, {
    entityType: "setting",
    entityId: `webhook:${w.id}`,
    action: "webhook.created",
    data: { url, events: input.events },
  });
  return { id: w.id, secret };
}

export async function deleteWebhook(actor: Actor, id: string) {
  assertCan(actor, "settings.manage");
  await db.webhook.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  await logActivity(db, actor, {
    entityType: "setting",
    entityId: `webhook:${id}`,
    action: "webhook.deleted",
  });
}

export async function revealWebhookSecret(actor: Actor, id: string, rotate: boolean) {
  assertCan(actor, "settings.manage");
  const w = await db.webhook.findFirst({ where: { id, deletedAt: null } });
  if (!w) throw notFound("Webhook");
  if (!rotate) return { secret: w.secret };
  const secret = newSecret();
  await db.webhook.update({ where: { id }, data: { secret } });
  await logActivity(db, actor, {
    entityType: "setting",
    entityId: `webhook:${id}`,
    action: "webhook.secret_rotated",
  });
  return { secret };
}

type Envelope = {
  id: string;
  type: string;
  createdAt: string;
  actor: { type: string; id: string | null };
  payload: unknown;
  app: "monk-os";
  version: 1;
};

async function post(
  webhook: { id: string; url: string; secret: string },
  env: Envelope,
  attempt: number,
) {
  const body = JSON.stringify(env);
  const started = Date.now();
  let statusCode: number | null = null;
  let error: string | null = null;
  try {
    const res = await fetch(webhook.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "MonkOS-Webhooks/1",
        "x-monk-event": env.type,
        "x-monk-delivery": env.id,
        "x-monk-signature": signBody(webhook.secret, body),
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "manual",
    });
    statusCode = res.status;
    if (!res.ok) error = `HTTP ${res.status}`;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const ok = !error;
  await db.webhookDelivery.create({
    data: {
      webhookId: webhook.id,
      eventId: env.id,
      eventType: env.type,
      attempt,
      statusCode,
      ok,
      error: error?.slice(0, 500),
      durationMs: Date.now() - started,
    },
  });
  await db.webhook.update({
    where: { id: webhook.id },
    data: {
      lastDeliveryAt: new Date(),
      lastStatus: statusCode,
      consecutiveFailures: ok ? 0 : { increment: 1 },
    },
  });
  return { ok, statusCode, error };
}

/** Dispatcher handler for every event ("*"). */
export async function deliverEvent(event: OutboxEvent) {
  const hooks = (await db.webhook.findMany({ where: { isActive: true, deletedAt: null } })).filter(
    (w) => matchesEvent(w.events, event.type),
  );
  if (!hooks.length) return;
  const done = await db.webhookDelivery.findMany({
    where: { eventId: event.id, ok: true },
    select: { webhookId: true },
  });
  const pending = hooks.filter((h) => !done.some((d) => d.webhookId === h.id));
  const envelope: Envelope = {
    id: event.id,
    type: event.type,
    createdAt: event.createdAt.toISOString(),
    actor: { type: event.actorType, id: event.actorId },
    payload: event.payload,
    app: "monk-os",
    version: 1,
  };
  const results = await Promise.all(pending.map((h) => post(h, envelope, event.attempts + 1)));
  const failed = results.filter((r) => !r.ok);
  if (failed.length)
    throw new Error(
      `${failed.length} webhook delivery failed: ${failed.map((f) => f.error).join("; ")}`,
    );
}

/** "Send test" button: a signed ping straight to one webhook (not via the outbox). */
export async function sendTestWebhook(actor: Actor, id: string) {
  assertCan(actor, "settings.manage");
  const w = await db.webhook.findFirst({ where: { id, deletedAt: null } });
  if (!w) throw notFound("Webhook");
  return post(
    w,
    {
      id: `test_${randomUUID()}`,
      type: "webhook.test",
      createdAt: new Date().toISOString(),
      actor: { type: actor.type, id: actor.id },
      payload: { message: "Hello from Monk OS" },
      app: "monk-os",
      version: 1,
    },
    1,
  );
}
