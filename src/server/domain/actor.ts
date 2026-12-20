import type { ActorType, Role } from "@/generated/prisma/enums";

/**
 * Every domain function receives an Actor. Humans, future AI agents and the
 * system (cron) are treated the same way by permissions and audit logging.
 */
export type UserActor = {
  type: "USER";
  id: string;
  name: string;
  roles: Role[];
};

export type AgentActor = {
  type: "AGENT";
  id: string;
  name: string;
  scopes: string[];
};

export type SystemActor = {
  type: "SYSTEM";
  id: null;
  name: string; // e.g. "cron:spillover"
};

export type Actor = UserActor | AgentActor | SystemActor;

export function systemActor(name: string): SystemActor {
  return { type: "SYSTEM", id: null, name };
}

export function actorRef(actor: Actor): { actorType: ActorType; actorId: string | null } {
  return { actorType: actor.type, actorId: actor.id };
}
