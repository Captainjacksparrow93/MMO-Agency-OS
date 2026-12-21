import { test } from "node:test";
import assert from "node:assert/strict";
import {
  firstPassRate,
  healthBand,
  healthFactors,
  healthScore,
  type HealthInputs,
} from "../src/server/domain/health/score.ts";

const base: HealthInputs = {
  done: 18,
  doneOnTime: 18,
  lateOpen: 0,
  planned: 20,
  delivered: 14,
  elapsed: 0.7,
  open: 6,
  overdue: 0,
  sentToClient: 10,
  clientRevisions: 0,
  turnaroundDays: [1, 2],
  spillsClient: 0,
  spillsAgency: 0,
  totalTasks: 24,
  manualRating: 5,
};

test("a client doing great scores 100 and is green", () => {
  const s = healthScore(healthFactors(base));
  assert.equal(s, 100);
  assert.equal(healthBand(s), "green");
});

test("problems pull the score down, factor by factor", () => {
  const f = healthFactors({
    ...base,
    doneOnTime: 9,
    lateOpen: 2,
    overdue: 3,
    clientRevisions: 5,
    turnaroundDays: [6, 8],
    spillsClient: 2,
    spillsAgency: 1,
    manualRating: 2,
  });
  const byKey = Object.fromEntries(f.map((x) => [x.key, x.score]));
  assert.equal(byKey.onTime, 9 / 20);
  assert.equal(byKey.overdue, 0.5);
  assert.equal(byKey.revisionRate, 0.5);
  assert.equal(byKey.approvalTurnaround, 0.375); // 7 days avg
  assert.equal(byKey.spillovers, 1 - (3 / 24) * 2);
  assert.equal(byKey.manualRating, 0.25);
  const s = healthScore(f)!;
  assert.ok(s < 60, `score ${s} should be red`);
  assert.equal(healthBand(s), "red");
  assert.match(f.find((x) => x.key === "spillovers")!.value, /2 client-caused, 1 agency-caused/);
});

test("factors without data are left out, weights re-normalised", () => {
  const f = healthFactors({
    ...base,
    sentToClient: 0,
    turnaroundDays: [],
    manualRating: null,
    planned: 0,
  });
  assert.equal(f.filter((x) => x.score === null).length, 4);
  assert.equal(healthScore(f), 100, "remaining factors are perfect");
  const none = healthFactors({
    ...base,
    done: 0,
    doneOnTime: 0,
    lateOpen: 0,
    planned: 0,
    open: 0,
    overdue: 0,
    sentToClient: 0,
    turnaroundDays: [],
    totalTasks: 0,
    manualRating: null,
  });
  assert.equal(healthScore(none), null);
  assert.equal(healthBand(null), null);
});

test("completion is judged against how far through the month we are", () => {
  const early = healthFactors({ ...base, delivered: 3, elapsed: 0.15 }).find(
    (x) => x.key === "completion",
  )!;
  assert.equal(early.score, 1, "3/20 after 15% of the month is on pace");
  const late = healthFactors({ ...base, delivered: 3, elapsed: 0.9 }).find(
    (x) => x.key === "completion",
  )!;
  assert.ok(late.score! < 0.2);
});

test("bands follow thresholds", () => {
  assert.equal(healthBand(80), "green");
  assert.equal(healthBand(79), "amber");
  assert.equal(healthBand(60), "amber");
  assert.equal(healthBand(59), "red");
  assert.equal(healthBand(70, { green: 90, amber: 70 }), "amber");
});

test("SOP first-pass rate", () => {
  assert.equal(firstPassRate([]), null);
  assert.equal(
    firstPassRate([
      { taskId: "a", hadInternalRevision: false },
      { taskId: "b", hadInternalRevision: true },
      { taskId: "c", hadInternalRevision: false },
      { taskId: "d", hadInternalRevision: false },
    ]),
    0.75,
  );
});
