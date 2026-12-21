import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import { emitEvent } from "@/server/events/emit";
import {
  ClientNoteSchema,
  CreateClientSchema,
  UpdateClientSchema,
  type CreateClientInput,
} from "@/lib/schemas/client";
import { fromDateKey } from "@/lib/date";
import { logActivity } from "../activity";
import type { Actor } from "../actor";
import { conflict, invalid, notFound } from "../errors";

type ClientFields = Omit<CreateClientInput, "code">;

function compactLinks(links: Record<string, string | undefined>) {
  const entries = Object.entries(links).filter(([, v]) => !!v);
  return entries.length ? (Object.fromEntries(entries) as Prisma.InputJsonValue) : undefined;
}

async function assertPms(input: Pick<ClientFields, "executionPmId" | "commsPmId">) {
  const ids = [input.executionPmId, input.commsPmId].filter(Boolean) as string[];
  if (!ids.length) return;
  const users = await db.user.findMany({
    where: { id: { in: ids }, isActive: true, deletedAt: null },
    select: { id: true, roles: true },
  });
  const ok = (id: string | undefined, role: "PM_EXECUTION" | "PM_CLIENT_COMMS") =>
    !id || users.some((u) => u.id === id && (u.roles.includes(role) || u.roles.includes("ADMIN")));
  const fe: Record<string, string> = {};
  if (!ok(input.executionPmId, "PM_EXECUTION"))
    fe.executionPmId = "Pick an Execution PM (or Admin)";
  if (!ok(input.commsPmId, "PM_CLIENT_COMMS")) fe.commsPmId = "Pick a Client Comms PM (or Admin)";
  if (Object.keys(fe).length) throw invalid("Check the PM assignments.", fe);
}

function data(input: ClientFields) {
  return {
    name: input.name,
    logoUrl: input.logoUrl ?? null,
    industry: input.industry ?? null,
    status: input.status,
    packageDescription: input.packageDescription ?? null,
    startDate: input.startDate ? fromDateKey(input.startDate) : null,
    driveFolderUrl: input.driveFolderUrl ?? null,
    driveLinks: compactLinks(input.driveLinks) ?? undefined,
    socialLinks: compactLinks(input.socialLinks) ?? undefined,
    contactName: input.contactName ?? null,
    contactPhone: input.contactPhone ?? null,
    contactEmail: input.contactEmail ?? null,
    executionPmId: input.executionPmId ?? null,
    commsPmId: input.commsPmId ?? null,
    spilloverCountsAgainst: input.spilloverCountsAgainst,
  };
}

export async function createClient(actor: Actor, raw: unknown) {
  assertCan(actor, "client.create");
  const input = CreateClientSchema.parse(raw);
  await assertPms(input);
  const existing = await db.client.findUnique({
    where: { code: input.code },
    select: { name: true },
  });
  if (existing)
    throw invalid("That client code is taken.", {
      code: `${input.code} is already used by ${existing.name}`,
    });

  return db.$transaction(async (tx) => {
    const client = await tx.client.create({ data: { code: input.code, ...data(input) } });
    await logActivity(tx, actor, {
      entityType: "client",
      entityId: client.id,
      action: "client.created",
      data: { code: client.code },
    });
    await emitEvent(tx, actor, "client.created", { clientId: client.id, code: client.code });
    return { id: client.id, code: client.code };
  });
}

export async function updateClient(actor: Actor, raw: unknown) {
  const input = UpdateClientSchema.parse(raw);
  const before = await db.client.findFirst({ where: { id: input.clientId, deletedAt: null } });
  if (!before) throw notFound("Client");
  assertCan(actor, "client.edit", {
    executionPmId: before.executionPmId,
    commsPmId: before.commsPmId,
  });
  await assertPms(input);

  const next = data(input);
  const changed = (Object.keys(next) as (keyof typeof next)[]).filter(
    (k) => JSON.stringify(next[k] ?? null) !== JSON.stringify(before[k] ?? null),
  );
  if (!changed.length) return { id: before.id, code: before.code };

  return db.$transaction(async (tx) => {
    await tx.client.update({
      where: { id: before.id },
      data: {
        ...next,
        // undefined would keep old JSON; null-out when every link was cleared
        driveLinks: next.driveLinks ?? (changed.includes("driveLinks") ? {} : undefined),
        socialLinks: next.socialLinks ?? (changed.includes("socialLinks") ? {} : undefined),
      },
    });
    await logActivity(tx, actor, {
      entityType: "client",
      entityId: before.id,
      action: "client.updated",
      data: { fields: changed },
    });
    await emitEvent(tx, actor, "client.updated", { clientId: before.id, fields: changed });
    return { id: before.id, code: before.code };
  });
}

/** Soft delete. Blocked while the client still has open tasks. */
export async function archiveClient(actor: Actor, clientId: string) {
  assertCan(actor, "client.delete");
  const client = await db.client.findFirst({ where: { id: clientId, deletedAt: null } });
  if (!client) throw notFound("Client");
  const open = await db.task.count({
    where: {
      clientId,
      deletedAt: null,
      cancelledAt: null,
      status: { notIn: ["COMPLETED", "PUBLISHED"] },
    },
  });
  if (open > 0)
    throw conflict(
      `${client.name} still has ${open} open task${open === 1 ? "" : "s"}. Close or cancel them first.`,
    );
  await db.$transaction(async (tx) => {
    await tx.client.update({
      where: { id: clientId },
      data: { deletedAt: new Date(), status: "CHURNED" },
    });
    await logActivity(tx, actor, {
      entityType: "client",
      entityId: clientId,
      action: "client.archived",
    });
    await emitEvent(tx, actor, "client.archived", { clientId });
  });
}

export async function addClientNote(actor: Actor, raw: unknown) {
  assertCan(actor, "client.notes.write");
  const input = ClientNoteSchema.parse(raw);
  if (actor.type !== "USER") throw invalid("Only people can write client notes.");
  const client = await db.client.findFirst({
    where: { id: input.clientId, deletedAt: null },
    select: { id: true },
  });
  if (!client) throw notFound("Client");
  return db.$transaction(async (tx) => {
    const note = await tx.clientNote.create({
      data: { clientId: client.id, authorId: actor.id, channel: input.channel, body: input.body },
    });
    await logActivity(tx, actor, {
      entityType: "client",
      entityId: client.id,
      action: "client.note_added",
      data: { noteId: note.id, channel: note.channel },
    });
    await emitEvent(tx, actor, "client.note_added", { clientId: client.id, noteId: note.id });
    return { id: note.id };
  });
}
