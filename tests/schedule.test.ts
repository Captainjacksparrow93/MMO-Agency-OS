import { test } from "node:test";
import assert from "node:assert/strict";
import {
  behindScore,
  dueBefore,
  monthElapsed,
  nextMonth,
  prevMonth,
  rhythmDates,
  shiftMonth,
  trackStatus,
} from "../src/server/domain/deliverable/schedule.ts";
import { weekday } from "../src/lib/date.ts";

test("rhythmDates spreads across the rhythm weekdays and skips holidays", () => {
  // Jan 2027: Mon/Wed/Fri, Republic Day (Tue 26th) is irrelevant; 14th (Thu) too.
  const d = rhythmDates("2027-01", 12, [1, 3, 5], ["2027-01-15"]);
  assert.equal(d.length, 12);
  assert.ok(
    d.every((x) => [1, 3, 5].includes(weekday(x))),
    "all on Mon/Wed/Fri",
  );
  assert.ok(!d.includes("2027-01-15"), "skips the holiday");
  assert.deepEqual([...d].sort(), d, "chronological");
  assert.equal(new Set(d).size, 12, "no double booking when the rhythm has room");
});

test("rhythmDates falls back to working days when the rhythm is too tight", () => {
  const d = rhythmDates("2027-02", 8, [4]); // only 4 Thursdays
  assert.equal(d.length, 8);
  assert.equal(new Set(d).size, 8);
  assert.ok(
    d.every((x) => weekday(x) !== 0),
    "never on Sunday",
  );
  assert.deepEqual(rhythmDates("2027-02", 0, [1]), []);
});

test("dueBefore counts working days back, skipping weekends and holidays", () => {
  assert.equal(dueBefore("2027-01-13"), "2027-01-11"); // Wed → Mon
  assert.equal(dueBefore("2027-01-11"), "2027-01-07"); // Mon → Thu (skips weekend)
  assert.equal(dueBefore("2027-01-27", 2, ["2027-01-26"]), "2027-01-22"); // skips Republic Day + weekend
});

test("month helpers", () => {
  assert.equal(shiftMonth("2027-01-31", 1), "2027-02-28");
  assert.equal(nextMonth("2026-12"), "2027-01");
  assert.equal(prevMonth("2027-01"), "2026-12");
  assert.equal(monthElapsed("2026-12", "2026-12-15"), 15 / 31);
  assert.equal(monthElapsed("2027-01", "2026-12-15"), 0);
  assert.equal(monthElapsed("2026-11", "2026-12-15"), 1);
});

test("trackStatus compares delivered share with month elapsed", () => {
  const today = "2026-12-21"; // ~68% through December
  assert.equal(trackStatus(8, 8, "2026-12", today), "done");
  assert.equal(trackStatus(5, 8, "2026-12", today), "on_track"); // 62%
  assert.equal(trackStatus(3, 8, "2026-12", today), "behind"); // 37%
  assert.equal(trackStatus(1, 8, "2026-12", today), "at_risk");
  assert.equal(trackStatus(0, 8, "2027-01", today), "not_started");
  assert.equal(
    trackStatus(7, 8, "2026-11", today),
    "behind",
    "a finished month that's short is behind",
  );
  assert.equal(trackStatus(3, 8, "2026-11", today), "at_risk");
  assert.ok(behindScore(1, 8, "2026-12", today) < behindScore(5, 8, "2026-12", today));
});

test("monthGrid covers whole Monday-start weeks", async () => {
  const { monthGrid } = await import("../src/server/domain/deliverable/schedule.ts");
  const g = monthGrid("2027-01"); // Jan 1 2027 is a Friday, Jan 31 a Sunday
  assert.equal(g[0], "2026-12-28");
  assert.equal(g.at(-1), "2027-01-31");
  assert.equal(g.length % 7, 0);
  const feb = monthGrid("2027-02"); // Mon 1st → Sun 28th: exactly 4 weeks
  assert.deepEqual([feb[0], feb.at(-1), feb.length], ["2027-02-01", "2027-02-28", 28]);
});
