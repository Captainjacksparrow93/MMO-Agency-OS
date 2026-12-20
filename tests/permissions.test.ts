import { test } from "node:test";
import assert from "node:assert/strict";
import { can } from "../src/server/auth/permissions.ts";
import type { Actor } from "../src/server/domain/actor.ts";

const member: Actor = { type: "USER", id: "m", name: "M", roles: ["TEAM_MEMBER"] };
const pmExec: Actor = { type: "USER", id: "e", name: "E", roles: ["PM_EXECUTION"] };
const pmComms: Actor = { type: "USER", id: "c", name: "C", roles: ["PM_CLIENT_COMMS"] };
const admin: Actor = { type: "USER", id: "a", name: "A", roles: ["ADMIN"] };

test("admin can do everything", () => {
  assert.ok(can(admin, "user.manage"));
  assert.ok(can(admin, "settings.manage"));
});

test("team members can't edit SOPs, delete tasks or see reports", () => {
  assert.equal(can(member, "sop.manageStandard"), false);
  assert.equal(can(member, "sop.manageClient"), false);
  assert.equal(can(member, "task.delete"), false);
  assert.equal(can(member, "report.view"), false);
});

test("team members work only on their own tasks", () => {
  assert.ok(can(member, "task.work", { assigneeId: "m" }));
  assert.equal(can(member, "task.work", { assigneeId: "x" }), false);
  assert.ok(can(member, "task.attach", { assigneeId: "x", collaboratorIds: ["m"] }));
});

test("PM split", () => {
  assert.ok(can(pmExec, "sop.manageStandard"));
  assert.ok(can(pmExec, "task.reviewInternal"));
  assert.equal(can(pmExec, "task.publish"), false);
  assert.ok(can(pmComms, "sop.manageClient"));
  assert.equal(can(pmComms, "sop.manageStandard"), false);
  assert.ok(can(pmComms, "task.publish"));
  assert.ok(can(pmComms, "report.manage"));
  assert.equal(can(pmComms, "user.manage"), false);
});

test("agents are scoped; system is trusted; anonymous is denied", () => {
  const agent: Actor = {
    type: "AGENT",
    id: "ag",
    name: "SOP checker",
    scopes: ["task.view", "sop.*"],
  };
  assert.ok(can(agent, "task.view"));
  assert.ok(can(agent, "sop.view"));
  assert.equal(can(agent, "task.publish"), false);
  assert.ok(can({ type: "SYSTEM", id: null, name: "cron" }, "task.spillover"));
  assert.equal(can(null, "task.view"), false);
});
