import { test } from "node:test";
import assert from "node:assert/strict";
import {
  matchPlatform,
  matchPriority,
  parseLooseDate,
  parseSheetPaste,
  rowFieldErrors,
  emptyRow,
  type RowContext,
} from "../src/server/domain/task/rows.ts";

const ctx: RowContext = {
  today: "2026-12-21",
  types: [
    { code: "RL", name: "Reel", defaultRequiresPublishing: true },
    { code: "PS", name: "Post", defaultRequiresPublishing: true },
    { code: "RP", name: "Report", defaultRequiresPublishing: false },
  ],
  users: [
    { id: "u1", name: "Pranjal Shah", email: "pranjal@monkmediaone.test" },
    { id: "u2", name: "Bhavik Patel", email: "bhavik@monkmediaone.test" },
  ],
};

test("parseLooseDate reads day-first Indian formats", () => {
  assert.equal(parseLooseDate("2027-01-15", ctx.today), "2027-01-15");
  assert.equal(parseLooseDate("15/01/2027", ctx.today), "2027-01-15");
  assert.equal(parseLooseDate("5-1-27", ctx.today), "2027-01-05");
  assert.equal(parseLooseDate("15.01.2027", ctx.today), "2027-01-15");
  assert.equal(parseLooseDate("15 Jan 2027", ctx.today), "2027-01-15");
  assert.equal(parseLooseDate("Jan 15, 2027", ctx.today), "2027-01-15");
  assert.equal(parseLooseDate("3rd March", ctx.today), "2026-03-03");
  assert.equal(parseLooseDate("31/02/2027", ctx.today), null, "rejects impossible dates");
  assert.equal(parseLooseDate("tomorrow", ctx.today), null);
});

test("matchers are forgiving", () => {
  assert.equal(matchPlatform("IG"), "INSTAGRAM");
  assert.equal(matchPlatform("instagram"), "INSTAGRAM");
  assert.equal(matchPlatform("Meta Ads"), "META_ADS");
  assert.equal(matchPlatform("myspace"), null);
  assert.equal(matchPriority("urgent"), "URGENT");
  assert.equal(matchPriority("med"), "MEDIUM");
  assert.equal(matchPriority("p1"), "URGENT");
});

test("parseSheetPaste maps columns, skips the header and reports unknowns", () => {
  const text = [
    "Type\tPlatform\tTopic\tAssignee\tDue\tPublish\tPriority\tBrief",
    "Reels\tIG\tWinter routine\tPranjal\t10/01/2027\t12/01/2027\tHigh\tShow the 3-step routine",
    "RP\t\tMonthly report\tbhavik@monkmediaone.test\t31 Jan 2027\t\t\tDecember numbers",
    "Gif\tMySpace\tX\tNobody\tsoon\t\tasap\tb",
  ].join("\n");
  const { rows, problems } = parseSheetPaste(text, ctx);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], {
    typeCode: "RL",
    platform: "INSTAGRAM",
    topic: "Winter routine",
    assigneeId: "u1",
    dueDate: "2027-01-10",
    publishDate: "2027-01-12",
    priority: "HIGH",
    requiresPublishing: true,
    brief: "Show the 3-step routine",
  });
  assert.equal(rows[1]!.requiresPublishing, false, "type default decides publishing");
  assert.equal(rows[1]!.assigneeId, "u2");
  assert.equal(rows[1]!.priority, "MEDIUM");
  assert.equal(problems.length, 5);
  assert.ok(problems.every((p) => p.startsWith("Row 3:")));
});

test("rowFieldErrors enforces the required fields", () => {
  const ok = {
    ...emptyRow(),
    typeCode: "RL",
    platform: "INSTAGRAM",
    assigneeId: "u1",
    dueDate: "2027-01-10",
    publishDate: "2027-01-12",
    brief: "Do it",
  };
  assert.deepEqual(rowFieldErrors(ok, { isSocial: true }), {});
  const e = rowFieldErrors(
    { ...ok, platform: null, publishDate: "", brief: "" },
    { isSocial: true },
  );
  assert.deepEqual(Object.keys(e).sort(), ["brief", "platform", "publishDate"]);
  assert.deepEqual(
    rowFieldErrors(
      { ...ok, platform: null, requiresPublishing: false, publishDate: "" },
      { isSocial: false },
    ),
    {},
  );
  assert.ok(rowFieldErrors(ok, undefined).typeCode);
});
