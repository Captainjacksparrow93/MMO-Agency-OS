import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { ACTIONS, assertCan } from "@/server/auth/permissions";
import { emitEvent } from "@/server/events/emit";
import { logActivity } from "../activity";
import type { Actor, AgentActor } from "../actor";
import { notFound } from "../errors";
import { generateApiKey, hashApiKey, readApiKey } from "./keys";

/** Scopes an agent can be given: any permission action, or a whole area ("task.*"). */
export const AGENT_SCOPES = [
  ...ACTIONS,
  ...[...new Set(ACTIONS.map((a) => a.split(".")[0]))].map((a) => `${a}.*`),
];

const CreateSchema = z.object({
  name: z.string().trim().min(2, "Name the agent or tool").max(80),
  description: z.string().trim().max(300).optional(),
  scopes: z
    .array(z.string().refine((s) => AGENT_SCOPES.includes(s), "Unknown scope"))
    .min(1, "Pick at least one scope"),
});

export async function listAgents(actor: Actor) {
  assertCan(actor, "settings.manage");
  return db.agent.findMany({
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      description: true,
      scopes: true,
      keyPrefix: true,
      isActive: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });
}

/** Create an agent + API key. The key is returned once and never stored. */
export async function createAgent(actor: Actor, raw: unknown) {
  assertCan(actor, "settings.manage");
  const input = CreateSchema.parse(raw);
  const { key, hash, prefix } = generateApiKey();
  const a = await db.agent.create({
    data: {
      name: input.name,
      description: input.description,
      scopes: input.scopes,
      apiKeyHash: hash,
      keyPrefix: prefix,
      createdById: actor.type === "USER" ? actor.id : null,
    },
  });
  await logActivity(db, actor, {
    entityType: "setting",
    entityId: `agent:${a.id}`,
    action: "agent.created",
    data: { scopes: input.scopes },
  });
  await emitEvent(db, actor, "agent.created", { agentId: a.id, scopes: input.scopes });
  return { id: a.id, key };
}

export async function revokeAgent(actor: Actor, id: string) {
  assertCan(actor, "settings.manage");
  const a = await db.agent.findUnique({ where: { id } });
  if (!a) throw notFound("Agent");
  await db.agent.update({ where: { id }, data: { isActive: false } });
  await logActivity(db, actor, {
    entityType: "setting",
    entityId: `agent:${id}`,
    action: "agent.revoked",
  });
}

/** Resolve the calling agent from the request's API key (null when missing/invalid/revoked). */
export async function authenticateApiKey(headers: {
  get(name: string): string | null;
}): Promise<AgentActor | null> {
  const key = readApiKey(headers);
  if (!key) return null;
  const a = await db.agent.findUnique({ where: { apiKeyHash: hashApiKey(key) } });
  if (!a || !a.isActive) return null;
  if (!a.lastUsedAt || Date.now() - a.lastUsedAt.getTime() > 5 * 60_000)
    await db.agent.update({ where: { id: a.id }, data: { lastUsedAt: new Date() } });
  return { type: "AGENT", id: a.id, name: a.name, scopes: a.scopes };
}
