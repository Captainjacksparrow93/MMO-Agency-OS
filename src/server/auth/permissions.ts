import type { Role } from "@/generated/prisma/enums";
import type { Actor } from "../domain/actor.ts";
import { forbidden } from "../domain/errors.ts";

/**
 * THE permissions policy for Monk OS. Every permission check in the app goes
 * through `can(actor, action, resource?)`. Never check roles in components.
 *
 * Role summary (PLAN §2):
 *  - ADMIN            everything
 *  - PM_EXECUTION     tasks, Standard SOPs + Client Instructions, internal review, spillovers, workload
 *  - PM_CLIENT_COMMS  Client Instructions, client approval, publishing, reports
 *  - TEAM_MEMBER      own tasks, tick checklists, submit, comment, attach files
 *  - AGENT (future)   scoped by `scopes`, e.g. "task.view" or "task.*"
 *
 * Pure module (no DB, no "server-only"), so the UI can also use it to hide
 * buttons. The server re-checks every action regardless.
 */

export const ACTIONS = [
  // users & settings
  "user.manage",
  "settings.manage",
  // clients
  "client.view",
  "client.create",
  "client.edit",
  "client.delete",
  "client.notes.write",
  // tasks
  "task.view",
  "task.viewAll", // see everyone's tasks, not just own
  "task.create",
  "task.edit",
  "task.assign",
  "task.delete", // soft delete / cancel
  "task.work", // start / tick checklist / submit (own or collaborating tasks)
  "task.reviewInternal",
  "task.reviewClient", // send to client, log client feedback, approve
  "task.publish", // schedule / publish
  "task.complete",
  "task.hold",
  "task.spillover",
  "task.comment",
  "task.attach",
  // SOPs
  "sop.view",
  "sop.manageStandard",
  "sop.manageClient",
  // deliverables, reports, health
  "plan.manage",
  "report.view",
  "report.manage",
  "health.view",
  "health.rate",
  "workload.view",
  // automation / API (agents get these as scopes; Admin has everything)
  "events.read",
] as const;

export type Action = (typeof ACTIONS)[number];

/** Optional context about the thing being acted on. */
export type Resource = {
  /** Task's assignee */
  assigneeId?: string | null;
  /** Task collaborators */
  collaboratorIds?: string[];
  /** Client's assigned PMs */
  executionPmId?: string | null;
  commsPmId?: string | null;
};

const ALL = new Set<Action>(ACTIONS);

const ROLE_ACTIONS: Record<Role, ReadonlySet<Action>> = {
  ADMIN: ALL,
  PM_EXECUTION: new Set<Action>([
    "client.view",
    "client.edit",
    "client.notes.write",
    "task.view",
    "task.viewAll",
    "task.create",
    "task.edit",
    "task.assign",
    "task.delete",
    "task.work",
    "task.reviewInternal",
    "task.complete",
    "task.hold",
    "task.spillover",
    "task.comment",
    "task.attach",
    "sop.view",
    "sop.manageStandard",
    "sop.manageClient",
    "plan.manage",
    "report.view",
    "health.view",
    "health.rate",
    "workload.view",
  ]),
  PM_CLIENT_COMMS: new Set<Action>([
    "client.view",
    "client.edit",
    "client.notes.write",
    "task.view",
    "task.viewAll",
    "task.create",
    "task.edit",
    "task.work",
    "task.reviewClient",
    "task.publish",
    "task.complete",
    "task.hold",
    "task.comment",
    "task.attach",
    "sop.view",
    "sop.manageClient",
    "plan.manage",
    "report.view",
    "report.manage",
    "health.view",
    "health.rate",
    "workload.view",
  ]),
  TEAM_MEMBER: new Set<Action>([
    "client.view",
    "task.view",
    "task.work",
    "task.comment",
    "task.attach",
    "sop.view",
  ]),
};

/** Actions a team member may only perform on tasks they are assigned to / collaborate on. */
const OWN_TASK_ONLY = new Set<Action>(["task.work", "task.attach"]);

function isOnTask(userId: string, r?: Resource) {
  if (!r) return false;
  return r.assigneeId === userId || (r.collaboratorIds ?? []).includes(userId);
}

export function can(actor: Actor | null | undefined, action: Action, resource?: Resource): boolean {
  if (!actor) return false;

  if (actor.type === "SYSTEM") return true;

  if (actor.type === "AGENT") {
    const [area] = action.split(".");
    return actor.scopes.includes(action) || actor.scopes.includes(`${area}.*`);
  }

  // USER: union of all role grants
  const roles = actor.roles;
  if (roles.includes("ADMIN")) return true;

  const granted = roles.some((r) => ROLE_ACTIONS[r].has(action));
  if (!granted) return false;

  // Team-member-only users can only work on their own tasks.
  const isPm = roles.includes("PM_EXECUTION") || roles.includes("PM_CLIENT_COMMS");
  if (!isPm && OWN_TASK_ONLY.has(action)) return isOnTask(actor.id, resource);

  return true;
}

/** Throws a FORBIDDEN-style error when not allowed. */
export function assertCan(actor: Actor | null | undefined, action: Action, resource?: Resource) {
  if (!can(actor, action, resource)) throw forbidden(`You don't have permission for ${action}.`);
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  PM_EXECUTION: "PM · Execution",
  PM_CLIENT_COMMS: "PM · Client Comms",
  TEAM_MEMBER: "Team Member",
};
