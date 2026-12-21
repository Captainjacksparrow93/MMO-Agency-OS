import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compareTasks,
  filtersToQuery,
  parseTaskFilters,
  tabRange,
  weekStart,
} from "../src/server/domain/task/filters.ts";
import { extractMentions } from "../src/server/domain/task/mentions.ts";
import { sopApplies } from "../src/server/domain/sop/match.ts";

test("parseTaskFilters defaults and sanitises", () => {
  const f = parseTaskFilters({
    tab: "nope",
    client: "bio",
    status: "IN_REVIEW",
    platform: "TIKTOK",
    overdue: "1",
    q: "  reel ",
  });
  assert.equal(f.tab, "today");
  assert.equal(f.view, "person");
  assert.equal(f.client, "BIO");
  assert.equal(f.status, "IN_REVIEW");
  assert.equal(f.platform, undefined);
  assert.equal(f.overdue, true);
  assert.equal(f.q, "reel");
  assert.equal(filtersToQuery(f), "?client=BIO&status=IN_REVIEW&q=reel&overdue=1");
});

test("tab ranges in IST calendar days", () => {
  const today = "2026-12-23"; // Wednesday
  assert.deepEqual(tabRange({ tab: "today" }, today), { from: today, to: today });
  assert.deepEqual(tabRange({ tab: "dayafter" }, today), { from: "2026-12-25", to: "2026-12-25" });
  assert.deepEqual(tabRange({ tab: "week" }, today), { from: "2026-12-21", to: "2026-12-27" });
  assert.deepEqual(tabRange({ tab: "month" }, today), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(tabRange({ tab: "custom", from: "2027-01-05", to: "2027-01-01" }, today), {
    from: "2027-01-05",
    to: "2027-01-05",
  });
  assert.equal(tabRange({ tab: "all" }, today), null);
  assert.equal(
    weekStart("2026-12-27"),
    "2026-12-21",
    "Sunday belongs to the week that started Monday",
  );
});

test("compareTasks: overdue, then due date, time, priority", () => {
  const t = (
    dueDate: string,
    dueTime: string | null,
    priority: "LOW" | "URGENT",
    overdue = false,
  ) => ({ dueDate, dueTime, priority, overdue });
  const sorted = [
    t("2026-12-23", null, "LOW"),
    t("2026-12-23", "10:00", "LOW"),
    t("2026-12-23", null, "URGENT"),
    t("2026-12-20", null, "LOW", true),
  ].sort(compareTasks);
  assert.deepEqual(
    sorted.map((x) => [x.dueDate, x.dueTime, x.priority]),
    [
      ["2026-12-20", null, "LOW"],
      ["2026-12-23", "10:00", "LOW"],
      ["2026-12-23", null, "URGENT"],
      ["2026-12-23", null, "LOW"],
    ],
  );
});

test("extractMentions by first name or full name", () => {
  const users = [
    { id: "u1", name: "Pranjal Shah" },
    { id: "u2", name: "Riya Mehta" },
  ];
  assert.deepEqual(extractMentions("@pranjal please fix, cc @RiyaMehta and @nobody", users), [
    "u1",
    "u2",
  ]);
  assert.deepEqual(extractMentions("mail me at x@pranjal.com", users), []);
});

test("sopApplies scoping", () => {
  const task = { clientId: "c1", typeCode: "RL", platform: "INSTAGRAM" as const };
  const sop = {
    kind: "STANDARD" as const,
    clientId: null,
    taskTypes: [],
    platforms: [],
    isActive: true,
  };
  assert.equal(sopApplies(sop, task), true);
  assert.equal(sopApplies({ ...sop, taskTypes: ["PS"] }, task), false);
  assert.equal(sopApplies({ ...sop, platforms: ["LINKEDIN"] }, task), false);
  assert.equal(
    sopApplies({ ...sop, platforms: ["INSTAGRAM"] }, { ...task, platform: null }),
    false,
  );
  assert.equal(sopApplies({ ...sop, kind: "CLIENT", clientId: "c2" }, task), false);
  assert.equal(sopApplies({ ...sop, kind: "CLIENT", clientId: "c1" }, task), true);
  assert.equal(sopApplies({ ...sop, isActive: false }, task), false);
});
