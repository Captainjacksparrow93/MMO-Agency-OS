/**
 * Task status state machine (PLAN §3.3). PURE module: no DB, no framework.
 *
 *   TODO → IN_PROGRESS → IN_REVIEW ⇄ REVISION → APPROVED → SCHEDULED → PUBLISHED → COMPLETED
 *                   ↘ ON_HOLD (from any active status, with a reason) ↗
 *
 * - `TRANSITIONS` is the single table of allowed moves, who may make them
 *   (a permission action from permissions.ts) and the guards that must pass.
 * - The UI calls `availableTransitions` to render only valid buttons (and to
 *   explain blocked ones). The server calls `checkTransition` before writing.
 *   Never trust the UI.
 *
 * `transitionTask` in ./service.ts is the only place that persists a move.
 */
import type { ReviewStage, TaskStatus } from "../../../generated/prisma/enums.ts";
import { can, type Action } from "../../auth/permissions.ts";
import type { Actor } from "../actor.ts";

export type TransitionId =
  | "start"
  | "submit"
  | "resume_revision"
  | "resubmit"
  | "approve_internal"
  | "send_to_client"
  | "request_revision_internal"
  | "request_revision_client"
  | "approve_client"
  | "schedule"
  | "publish"
  | "complete_unpublished"
  | "complete"
  | "hold"
  | "release_hold";

/** What the guards can see about the task. */
export type TaskSnapshot = {
  status: TaskStatus;
  reviewStage: ReviewStage | null;
  requiresPublishing: boolean;
  assigneeId: string | null;
  collaboratorIds: string[];
  statusBeforeHold: TaskStatus | null;
  /** SUBMIT-phase items still open: required ones not ticked + optional ones neither ticked nor skipped. */
  requiredChecklistRemaining: number;
  /** Required REVIEW-phase (reviewer checklist) items not ticked. */
  requiredReviewRemaining: number;
  /** Whether the task has any checklist items at all. */
  hasChecklist: boolean;
  /** Client Comms PM has sent it to the client (client-stage review). */
  sentToClient: boolean;
  cancelled: boolean;
};

/** Extra input supplied with the transition request. */
export type TransitionInput = {
  note?: string | null;
  publishedUrl?: string | null;
  scheduledAt?: Date | string | null;
  /** Reviewer checklist items marked failed (Phase 2 requires ≥1 for internal revision when a review checklist exists). */
  failedItemIds?: string[];
};

/** Failed-item id meaning "the problem isn't covered by any checklist item". */
export const OTHER_FAILURE = "__other__";

type GuardResult = string | null; // null = pass, string = human reason it's blocked
type Guard = (task: TaskSnapshot, input: TransitionInput) => GuardResult;

const ACTIVE: TaskStatus[] = [
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "REVISION",
  "APPROVED",
  "SCHEDULED",
];

const guards = {
  hasAssignee: (t) => (t.assigneeId ? null : "Assign someone before starting"),
  checklistComplete: (t) =>
    t.requiredChecklistRemaining === 0
      ? null
      : `Tick ${t.requiredChecklistRemaining} remaining checklist item${t.requiredChecklistRemaining === 1 ? "" : "s"} to submit`,
  reviewChecklistComplete: (t) =>
    t.requiredReviewRemaining === 0
      ? null
      : `Tick ${t.requiredReviewRemaining} review checklist item${t.requiredReviewRemaining === 1 ? "" : "s"} to approve`,
  failedItemsPicked: (t, i) =>
    !t.hasChecklist || (i.failedItemIds?.length ?? 0) > 0
      ? null
      : "Pick which checklist item(s) failed",
  notSentToClient: (t) => (t.sentToClient ? "Already sent to the client" : null),
  sentToClient: (t) => (t.sentToClient ? null : "Mark it as sent to the client first"),
  hasNote: (_t, i) => (i.note && i.note.trim().length >= 3 ? null : "Add a note explaining why"),
  internalStage: (t) => (t.reviewStage === "INTERNAL" ? null : "Not in internal review"),
  clientStage: (t) => (t.reviewStage === "CLIENT" ? null : "Not in client review"),
  requiresPublishing: (t) => (t.requiresPublishing ? null : "This task isn't published"),
  noPublishing: (t) => (t.requiresPublishing ? "Schedule and publish this task first" : null),
  hasScheduledAt: (_t, i) => {
    if (!i.scheduledAt) return "Set the schedule date and time";
    const d = new Date(i.scheduledAt);
    return Number.isNaN(d.getTime()) ? "Schedule date-time is invalid" : null;
  },
  hasPublishedUrl: (_t, i) => {
    if (!i.publishedUrl) return "Paste the live post URL";
    try {
      const u = new URL(i.publishedUrl);
      return u.protocol === "http:" || u.protocol === "https:"
        ? null
        : "Post URL must start with http(s)://";
    } catch {
      return "Post URL is not a valid link";
    }
  },
  hasPriorStatus: (t) => (t.statusBeforeHold ? null : "Unknown status to resume to"),
} satisfies Record<string, Guard>;

export type TransitionDef = {
  id: TransitionId;
  label: string;
  from: TaskStatus[];
  /** Target status. "PREVIOUS" = statusBeforeHold. */
  to: TaskStatus | "PREVIOUS";
  /** Sets reviewStage / revisionSource as a side effect. */
  setReviewStage?: ReviewStage | null;
  setRevisionSource?: "INTERNAL" | "CLIENT";
  permission: Action;
  /** Requires the actor to be on the task (assignee/collaborator) unless they're a PM/Admin. */
  onTaskPermission?: boolean;
  guards: Guard[];
  /** Primary = the "next step" button. */
  primary?: boolean;
  tone?: "default" | "warning" | "danger" | "success";
};

export const TRANSITIONS: readonly TransitionDef[] = [
  {
    id: "start",
    label: "Start work",
    from: ["TODO"],
    to: "IN_PROGRESS",
    permission: "task.work",
    onTaskPermission: true,
    guards: [guards.hasAssignee],
    primary: true,
  },
  {
    id: "submit",
    label: "Submit for review",
    from: ["IN_PROGRESS"],
    to: "IN_REVIEW",
    setReviewStage: "INTERNAL",
    permission: "task.work",
    onTaskPermission: true,
    guards: [guards.checklistComplete],
    primary: true,
  },
  {
    id: "resume_revision",
    label: "Work on revision",
    from: ["REVISION"],
    to: "IN_PROGRESS",
    permission: "task.work",
    onTaskPermission: true,
    guards: [],
  },
  {
    id: "resubmit",
    label: "Resubmit for review",
    from: ["REVISION"],
    to: "IN_REVIEW",
    setReviewStage: "INTERNAL",
    permission: "task.work",
    onTaskPermission: true,
    guards: [guards.checklistComplete],
    primary: true,
  },
  {
    id: "approve_internal",
    label: "Approve & send to client",
    from: ["IN_REVIEW"],
    to: "IN_REVIEW",
    setReviewStage: "CLIENT",
    permission: "task.reviewInternal",
    guards: [guards.internalStage, guards.reviewChecklistComplete],
    primary: true,
    tone: "success",
  },
  {
    id: "send_to_client",
    label: "Mark sent to client",
    from: ["IN_REVIEW"],
    to: "IN_REVIEW",
    permission: "task.reviewClient",
    guards: [guards.clientStage, guards.notSentToClient],
    primary: true,
  },
  {
    id: "request_revision_internal",
    label: "Request revision",
    from: ["IN_REVIEW"],
    to: "REVISION",
    setReviewStage: null,
    setRevisionSource: "INTERNAL",
    permission: "task.reviewInternal",
    guards: [guards.internalStage, guards.hasNote, guards.failedItemsPicked],
    tone: "warning",
  },
  {
    id: "request_revision_client",
    label: "Client wants changes",
    from: ["IN_REVIEW"],
    to: "REVISION",
    setReviewStage: null,
    setRevisionSource: "CLIENT",
    permission: "task.reviewClient",
    guards: [guards.clientStage, guards.sentToClient, guards.hasNote],
    tone: "warning",
  },
  {
    id: "approve_client",
    label: "Mark client approved",
    from: ["IN_REVIEW"],
    to: "APPROVED",
    setReviewStage: null,
    permission: "task.reviewClient",
    guards: [guards.clientStage, guards.sentToClient],
    primary: true,
    tone: "success",
  },
  {
    id: "schedule",
    label: "Mark scheduled",
    from: ["APPROVED"],
    to: "SCHEDULED",
    permission: "task.publish",
    guards: [guards.requiresPublishing, guards.hasScheduledAt],
    primary: true,
  },
  {
    id: "complete_unpublished",
    label: "Complete",
    from: ["APPROVED"],
    to: "COMPLETED",
    permission: "task.complete",
    guards: [guards.noPublishing],
    primary: true,
    tone: "success",
  },
  {
    id: "publish",
    label: "Mark published",
    from: ["SCHEDULED"],
    to: "PUBLISHED",
    permission: "task.publish",
    guards: [guards.hasPublishedUrl],
    primary: true,
    tone: "success",
  },
  {
    id: "complete",
    label: "Complete",
    from: ["PUBLISHED"],
    to: "COMPLETED",
    permission: "task.complete",
    guards: [],
    primary: true,
    tone: "success",
  },
  {
    id: "hold",
    label: "Put on hold",
    from: ACTIVE,
    to: "ON_HOLD",
    permission: "task.hold",
    guards: [guards.hasNote],
    tone: "danger",
  },
  {
    id: "release_hold",
    label: "Resume from hold",
    from: ["ON_HOLD"],
    to: "PREVIOUS",
    permission: "task.hold",
    guards: [guards.hasPriorStatus],
    primary: true,
  },
];

export type TransitionOption = {
  id: TransitionId;
  label: string;
  to: TaskStatus;
  primary: boolean;
  tone: NonNullable<TransitionDef["tone"]>;
  /** Empty when the transition can be made right now. */
  blockedBy: string[];
};

function resolveTarget(def: TransitionDef, task: TaskSnapshot): TaskStatus {
  return def.to === "PREVIOUS" ? (task.statusBeforeHold ?? "TODO") : def.to;
}

function isOnTask(actor: Actor, task: TaskSnapshot) {
  return (
    actor.type !== "USER" || task.assigneeId === actor.id || task.collaboratorIds.includes(actor.id)
  );
}

function hasPermission(actor: Actor, def: TransitionDef, task: TaskSnapshot) {
  return can(actor, def.permission, {
    assigneeId: task.assigneeId,
    collaboratorIds: task.collaboratorIds,
  });
}

/**
 * Transitions from the task's current status that this actor is permitted to
 * make. Guard failures are returned as `blockedBy` (input-independent guards
 * only make sense once input is known, so pass the input you have).
 */
export function availableTransitions(
  actor: Actor,
  task: TaskSnapshot,
  input: TransitionInput = {},
  opts: { ignoreInputGuards?: boolean } = {},
): TransitionOption[] {
  if (task.cancelled) return [];
  const inputGuards = new Set<Guard>([
    guards.hasNote,
    guards.hasScheduledAt,
    guards.hasPublishedUrl,
    guards.failedItemsPicked,
  ]);
  return TRANSITIONS.filter((d) => d.from.includes(task.status) && hasPermission(actor, d, task))
    .map((d) => ({
      id: d.id,
      label: d.label,
      to: resolveTarget(d, task),
      // Work steps (start/submit…) are only the *next step* for people on the
      // task; a PM can still use them as secondary actions to step in.
      primary: !!d.primary && (!d.onTaskPermission || isOnTask(actor, task)),
      tone: d.tone ?? "default",
      blockedBy: d.guards
        .filter((g) => !(opts.ignoreInputGuards && inputGuards.has(g)))
        .map((g) => g(task, input))
        .filter((r): r is string => r !== null),
    }))
    .filter((o) => {
      // Hide stage-mismatched review options entirely (they're never actionable).
      return !o.blockedBy.some(
        (b) =>
          b === "Not in internal review" ||
          b === "Not in client review" ||
          b === "Already sent to the client",
      );
    });
}

export type TransitionCheck =
  | { ok: true; def: TransitionDef; to: TaskStatus }
  | { ok: false; code: "ILLEGAL_TRANSITION" | "FORBIDDEN" | "GUARD_FAILED"; reasons: string[] };

/** Server-side gate. Call before persisting any status change. */
export function checkTransition(
  actor: Actor,
  task: TaskSnapshot,
  id: TransitionId,
  input: TransitionInput = {},
): TransitionCheck {
  if (task.cancelled)
    return { ok: false, code: "ILLEGAL_TRANSITION", reasons: ["Task is cancelled"] };
  const def = TRANSITIONS.find((d) => d.id === id);
  if (!def || !def.from.includes(task.status)) {
    return {
      ok: false,
      code: "ILLEGAL_TRANSITION",
      reasons: [`Can't "${id}" from ${task.status}`],
    };
  }
  if (!hasPermission(actor, def, task)) {
    return { ok: false, code: "FORBIDDEN", reasons: ["You can't make this change"] };
  }
  const reasons = def.guards.map((g) => g(task, input)).filter((r): r is string => r !== null);
  if (reasons.length) return { ok: false, code: "GUARD_FAILED", reasons };
  return { ok: true, def, to: resolveTarget(def, task) };
}
