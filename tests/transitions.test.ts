import { test } from "node:test";
import assert from "node:assert/strict";
import {
  availableTransitions,
  checkTransition,
  type TaskSnapshot,
} from "../src/server/domain/task/transitions.ts";
import type { Actor } from "../src/server/domain/actor.ts";

const member: Actor = { type: "USER", id: "u-member", name: "Ayush", roles: ["TEAM_MEMBER"] };
const other: Actor = { type: "USER", id: "u-other", name: "Bhavik", roles: ["TEAM_MEMBER"] };
const pmExec: Actor = { type: "USER", id: "u-pme", name: "PM Exec", roles: ["PM_EXECUTION"] };
const pmComms: Actor = { type: "USER", id: "u-pmc", name: "PM Comms", roles: ["PM_CLIENT_COMMS"] };
const admin: Actor = { type: "USER", id: "u-admin", name: "Admin", roles: ["ADMIN"] };

const base: TaskSnapshot = {
  status: "TODO",
  reviewStage: null,
  requiresPublishing: true,
  assigneeId: "u-member",
  collaboratorIds: [],
  statusBeforeHold: null,
  requiredChecklistRemaining: 0,
  requiredReviewRemaining: 0,
  hasChecklist: true,
  sentToClient: false,
  cancelled: false,
};
const t = (over: Partial<TaskSnapshot>): TaskSnapshot => ({ ...base, ...over });

test("assignee can start; another team member cannot", () => {
  assert.equal(checkTransition(member, t({}), "start").ok, true);
  const r = checkTransition(other, t({}), "start");
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.code, "FORBIDDEN");
});

test("collaborator counts as on the task", () => {
  assert.equal(checkTransition(other, t({ collaboratorIds: ["u-other"] }), "start").ok, true);
});

test("cannot start without an assignee", () => {
  const r = checkTransition(pmExec, t({ assigneeId: null }), "start");
  assert.equal(!r.ok && r.code, "GUARD_FAILED");
});

test("submit is gated by the checklist", () => {
  const r = checkTransition(
    member,
    t({ status: "IN_PROGRESS", requiredChecklistRemaining: 3 }),
    "submit",
  );
  assert.equal(r.ok, false);
  assert.deepEqual(!r.ok && r.reasons, ["Tick 3 remaining checklist items to submit"]);
  assert.equal(checkTransition(member, t({ status: "IN_PROGRESS" }), "submit").ok, true);
});

test("illegal jumps are rejected", () => {
  const r = checkTransition(admin, t({ status: "TODO" }), "publish");
  assert.equal(!r.ok && r.code, "ILLEGAL_TRANSITION");
});

test("internal review: only PM-Execution (or admin) approves / requests revision", () => {
  const inReview = t({ status: "IN_REVIEW", reviewStage: "INTERNAL" });
  assert.equal(checkTransition(member, inReview, "approve_internal").ok, false);
  assert.equal(checkTransition(pmComms, inReview, "approve_internal").ok, false);
  const ok = checkTransition(pmExec, inReview, "approve_internal");
  assert.equal(ok.ok && ok.to, "IN_REVIEW");
  assert.equal(ok.ok && ok.def.setReviewStage, "CLIENT");
});

test("revision requires a note", () => {
  const inReview = t({ status: "IN_REVIEW", reviewStage: "INTERNAL" });
  assert.equal(checkTransition(pmExec, inReview, "request_revision_internal").ok, false);
  assert.equal(
    checkTransition(pmExec, inReview, "request_revision_internal", {
      note: "Logo is wrong",
      failedItemIds: ["i1"],
    }).ok,
    true,
  );
});

test("client stage: PM-Comms approves; stage must match", () => {
  const clientReview = t({ status: "IN_REVIEW", reviewStage: "CLIENT", sentToClient: true });
  assert.equal(checkTransition(pmComms, clientReview, "approve_client").ok, true);
  assert.equal(
    checkTransition(pmComms, t({ status: "IN_REVIEW", reviewStage: "INTERNAL" }), "approve_client")
      .ok,
    false,
  );
});

test("publishing needs schedule time then URL", () => {
  const approved = t({ status: "APPROVED" });
  assert.equal(checkTransition(pmComms, approved, "schedule").ok, false);
  assert.equal(
    checkTransition(pmComms, approved, "schedule", { scheduledAt: "2026-01-10T10:00:00Z" }).ok,
    true,
  );
  const scheduled = t({ status: "SCHEDULED" });
  assert.equal(
    checkTransition(pmComms, scheduled, "publish", { publishedUrl: "not a url" }).ok,
    false,
  );
  assert.equal(
    checkTransition(pmComms, scheduled, "publish", { publishedUrl: "https://instagram.com/p/abc" })
      .ok,
    true,
  );
});

test("non-publishing tasks go APPROVED → COMPLETED", () => {
  const approved = t({ status: "APPROVED", requiresPublishing: false });
  assert.equal(checkTransition(pmComms, approved, "complete_unpublished").ok, true);
  assert.equal(
    checkTransition(pmComms, approved, "schedule", { scheduledAt: "2026-01-10T10:00:00Z" }).ok,
    false,
  );
  assert.equal(
    checkTransition(pmComms, t({ status: "APPROVED" }), "complete_unpublished").ok,
    false,
  );
});

test("hold needs a reason and resumes to the previous status", () => {
  const prog = t({ status: "IN_PROGRESS" });
  assert.equal(checkTransition(pmExec, prog, "hold").ok, false);
  assert.equal(
    checkTransition(pmExec, prog, "hold", { note: "Waiting on client photos" }).ok,
    true,
  );
  assert.equal(checkTransition(member, prog, "hold", { note: "x x x" }).ok, false);
  const r = checkTransition(
    pmExec,
    t({ status: "ON_HOLD", statusBeforeHold: "IN_PROGRESS" }),
    "release_hold",
  );
  assert.equal(r.ok && r.to, "IN_PROGRESS");
});

test("cancelled tasks have no transitions", () => {
  assert.deepEqual(availableTransitions(admin, t({ cancelled: true })), []);
});

test("available transitions only show what the user may do", () => {
  const ids = availableTransitions(
    member,
    t({ status: "IN_PROGRESS", requiredChecklistRemaining: 2 }),
  ).map((o) => o.id);
  assert.deepEqual(ids, ["submit"]);
  const submit = availableTransitions(
    member,
    t({ status: "IN_PROGRESS", requiredChecklistRemaining: 2 }),
  )[0]!;
  assert.deepEqual(submit.blockedBy, ["Tick 2 remaining checklist items to submit"]);
  const pmIds = availableTransitions(
    pmExec,
    t({ status: "IN_REVIEW", reviewStage: "INTERNAL" }),
    {},
    { ignoreInputGuards: true },
  ).map((o) => o.id);
  assert.deepEqual(pmIds, ["approve_internal", "request_revision_internal", "hold"]);
});

test("work steps are the primary next step only for people on the task", async () => {
  const { availableTransitions } = await import("../src/server/domain/task/transitions.ts");
  const task = {
    status: "REVISION" as const,
    reviewStage: null,
    requiresPublishing: true,
    assigneeId: "member-1",
    collaboratorIds: [],
    statusBeforeHold: null,
    requiredChecklistRemaining: 0,
    requiredReviewRemaining: 0,
    hasChecklist: true,
    sentToClient: false,
    cancelled: false,
  };
  const pm = { type: "USER" as const, id: "pm-1", name: "Riya", roles: ["PM_EXECUTION" as const] };
  const member = {
    type: "USER" as const,
    id: "member-1",
    name: "Pranjal",
    roles: ["TEAM_MEMBER" as const],
  };
  const forPm = availableTransitions(pm, task);
  assert.ok(
    forPm.some((t) => t.id === "resubmit"),
    "PM can still step in",
  );
  assert.ok(
    forPm.every((t) => !t.primary || t.id === "hold"),
    "but it's not their primary next step",
  );
  assert.equal(availableTransitions(member, task).find((t) => t.primary)?.id, "resubmit");
});

test("internal approval needs the reviewer checklist done", () => {
  const r = checkTransition(
    pmExec,
    t({ status: "IN_REVIEW", reviewStage: "INTERNAL", requiredReviewRemaining: 2 }),
    "approve_internal",
  );
  assert.equal(!r.ok && r.reasons[0], "Tick 2 review checklist items to approve");
  assert.equal(
    checkTransition(pmExec, t({ status: "IN_REVIEW", reviewStage: "INTERNAL" }), "approve_internal")
      .ok,
    true,
  );
});

test("internal revision needs a note AND the failed checklist items", () => {
  const task = t({ status: "IN_REVIEW", reviewStage: "INTERNAL" });
  const r = checkTransition(pmExec, task, "request_revision_internal", { note: "Logo too small" });
  assert.deepEqual(!r.ok && r.reasons, ["Pick which checklist item(s) failed"]);
  assert.equal(
    checkTransition(pmExec, task, "request_revision_internal", {
      note: "Logo too small",
      failedItemIds: ["i1"],
    }).ok,
    true,
  );
  // No checklist at all → nothing to pick.
  assert.equal(
    checkTransition(pmExec, t({ ...task, hasChecklist: false }), "request_revision_internal", {
      note: "Logo too small",
    }).ok,
    true,
  );
});

test("client hand-off: send to client before client approval/feedback", () => {
  const clientStage = t({ status: "IN_REVIEW", reviewStage: "CLIENT" });
  const before = availableTransitions(pmComms, clientStage, {}, { ignoreInputGuards: true });
  assert.equal(before.find((o) => o.primary && !o.blockedBy.length)?.id, "send_to_client");
  assert.deepEqual(before.find((o) => o.id === "approve_client")?.blockedBy, [
    "Mark it as sent to the client first",
  ]);
  assert.equal(
    checkTransition(pmExec, clientStage, "send_to_client").ok,
    false,
    "Execution PM can't send to client",
  );
  const sent = t({ ...clientStage, sentToClient: true });
  const after = availableTransitions(pmComms, sent, {}, { ignoreInputGuards: true });
  assert.equal(
    after.some((o) => o.id === "send_to_client"),
    false,
    "send option disappears once sent",
  );
  assert.equal(checkTransition(pmComms, sent, "approve_client").ok, true);
});
