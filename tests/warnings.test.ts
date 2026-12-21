import { test } from "node:test";
import assert from "node:assert/strict";
import { taskWarnings, type WarningContext } from "../src/server/domain/task/warnings.ts";

const ctx: WarningContext = {
  holidays: [{ date: "2027-01-26", name: "Republic Day" }],
  existing: [{ code: "BIO-2701-RL-01", clientId: "c1", typeCode: "RL", publishDate: "2027-01-12" }],
  loadByAssigneeDay: { "u1|2027-01-11": 2 },
  users: [{ id: "u1", name: "Pranjal", dailyTaskLimit: 3 }],
};
const row = {
  clientId: "c1",
  typeCode: "PS",
  assigneeId: null,
  dueDate: "2027-01-11",
  publishDate: "2027-01-13",
};

test("no warnings for a clean weekday row", () => {
  assert.deepEqual(taskWarnings([row], ctx), []);
});

test("weekend, holiday and publish-before-due", () => {
  const w = taskWarnings(
    [
      { ...row, dueDate: "2027-01-09", publishDate: null }, // Saturday
      { ...row, dueDate: "2027-01-26", publishDate: null },
      { ...row, dueDate: "2027-01-14", publishDate: "2027-01-13" },
    ],
    ctx,
  );
  assert.deepEqual(
    w.map((x) => [x.row, x.kind]),
    [
      [1, "weekend"],
      [2, "holiday"],
      [3, "publish_before_due"],
    ],
  );
});

test("duplicate guard: against existing tasks and within the batch", () => {
  const w = taskWarnings(
    [
      { ...row, typeCode: "RL", publishDate: "2027-01-12" },
      { ...row, publishDate: "2027-01-15" },
      { ...row, publishDate: "2027-01-15" },
    ],
    ctx,
  );
  assert.deepEqual(
    w.map((x) => [x.row, x.kind]),
    [
      [1, "duplicate"],
      [3, "duplicate"],
    ],
  );
  assert.match(w[0]!.message, /BIO-2701-RL-01/);
});

test("workload warning fires once when the daily limit is crossed", () => {
  const w = taskWarnings(
    [1, 2, 3].map(() => ({ ...row, assigneeId: "u1", publishDate: null })),
    ctx,
  );
  assert.deepEqual(
    w.map((x) => [x.row, x.kind]),
    [[2, "workload"]],
  );
  assert.match(w[0]!.message, /4 tasks due/);
});
