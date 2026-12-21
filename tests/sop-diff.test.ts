import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checklistDiff,
  diffSummary,
  versionChanges,
  type LatestSop,
  type SopSnapshot,
  type TaskChecklistRow,
} from "../src/server/domain/sop/diff.ts";

const item = (id: string, text: string, extra: Partial<LatestSop["items"][number]> = {}) => ({
  id,
  text,
  isRequired: true,
  phase: "SUBMIT" as const,
  order: 0,
  helpUrl: null,
  ...extra,
});
const row = (id: string, sopItemId: string, text: string): TaskChecklistRow => ({
  id,
  sopItemId,
  sopId: "s1",
  textSnapshot: text,
  isRequired: true,
  phase: "SUBMIT",
  helpUrl: null,
});

test("checklistDiff finds new, changed and removed items", () => {
  const rows = [
    row("r1", "a", "Exported 1080x1920"),
    row("r2", "b", "Brand fonts"),
    row("r3", "c", "Old rule"),
  ];
  const latest: LatestSop[] = [
    {
      id: "s1",
      kind: "STANDARD",
      version: 2,
      items: [
        item("a", "Exported 1080x1920"),
        item("b", "Brand fonts used"),
        item("d", "Safe zones"),
      ],
    },
    { id: "s2", kind: "CLIENT", version: 1, items: [item("e", "Never use red")] },
  ];
  const d = checklistDiff(rows, latest);
  assert.deepEqual(
    d.added.map((x) => x.item.id),
    ["d", "e"],
  );
  assert.deepEqual(
    d.changed.map((x) => x.rowId),
    ["r2"],
  );
  assert.deepEqual(
    d.removed.map((x) => x.rowId),
    ["r3"],
  );
  assert.equal(diffSummary(d), "2 new items, 1 changed, 1 removed");
});

test("checklistDiff is empty when the snapshot is current", () => {
  const d = checklistDiff(
    [row("r1", "a", "X")],
    [{ id: "s1", kind: "STANDARD", version: 1, items: [item("a", "X")] }],
  );
  assert.equal(diffSummary(d), "");
});

test("versionChanges describes edits for the history screen", () => {
  const v1: SopSnapshot = {
    title: "Reel SOP",
    kind: "STANDARD",
    clientId: null,
    taskTypes: ["RL"],
    platforms: [],
    isActive: true,
    items: [item("a", "Exported"), item("b", "Fonts"), item("c", "Old")],
  };
  const v2: SopSnapshot = {
    ...v1,
    title: "Reel SOP – Instagram",
    platforms: ["INSTAGRAM"],
    items: [
      item("b", "Brand fonts", { isRequired: false }),
      item("a", "Exported"),
      item("d", "Safe zones", { phase: "REVIEW" }),
    ],
  };
  assert.deepEqual(versionChanges(v1, v2), [
    "Renamed “Reel SOP” → “Reel SOP – Instagram”",
    "Platforms: all → INSTAGRAM",
    "Reworded “Fonts” → “Brand fonts”",
    "“Brand fonts” is now optional",
    "Added “Safe zones”",
    "Removed “Old”",
    "Reordered items",
  ]);
  assert.deepEqual(versionChanges(null, v1), ["Created with 3 items"]);
  assert.deepEqual(versionChanges(v1, v1), ["No changes"]);
});
