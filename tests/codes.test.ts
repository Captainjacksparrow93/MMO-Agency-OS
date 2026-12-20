import { test } from "node:test";
import assert from "node:assert/strict";
import { formatTaskCode, formatTaskTitle, parseTaskCode } from "../src/server/domain/task/codes.ts";
import { yymm } from "../src/lib/date.ts";

test("formats task codes per the universal pattern", () => {
  assert.equal(
    formatTaskCode({ clientCode: "BIO", yymm: "2601", typeCode: "RL", seq: 3 }),
    "BIO-2601-RL-03",
  );
  assert.equal(
    formatTaskCode({ clientCode: "AMZ", yymm: "2601", typeCode: "PS", seq: 12 }),
    "AMZ-2601-PS-12",
  );
  assert.equal(
    formatTaskCode({ clientCode: "BIO", yymm: "2601", typeCode: "AH", seq: 1 }),
    "BIO-2601-AH-01",
  );
  assert.equal(
    formatTaskCode({ clientCode: "BIO", yymm: "2601", typeCode: "ST", seq: 104 }),
    "BIO-2601-ST-104",
  );
});

test("rejects malformed parts", () => {
  assert.throws(() => formatTaskCode({ clientCode: "bio", yymm: "2601", typeCode: "RL", seq: 1 }));
  assert.throws(() => formatTaskCode({ clientCode: "BIOT", yymm: "2601", typeCode: "RL", seq: 1 }));
  assert.throws(() => formatTaskCode({ clientCode: "BIO", yymm: "261", typeCode: "RL", seq: 1 }));
  assert.throws(() => formatTaskCode({ clientCode: "BIO", yymm: "2601", typeCode: "R", seq: 1 }));
  assert.throws(() => formatTaskCode({ clientCode: "BIO", yymm: "2601", typeCode: "RL", seq: 0 }));
});

test("parses codes round-trip", () => {
  assert.deepEqual(parseTaskCode("BIO-2601-RL-03"), {
    clientCode: "BIO",
    yy: "26",
    mm: "01",
    typeCode: "RL",
    seq: 3,
    isAdhoc: false,
  });
  assert.equal(parseTaskCode("BIO-2601-AH-07")?.isAdhoc, true);
  assert.equal(parseTaskCode("nope"), null);
});

test("YYMM comes from the date key", () => {
  assert.equal(yymm("2026-01-15"), "2601");
  assert.equal(yymm("2026-12-31"), "2612");
});

test("auto title", () => {
  assert.equal(
    formatTaskTitle({
      clientName: "Biotane",
      platform: "INSTAGRAM",
      typeName: "Reel",
      seq: 3,
      topic: "Winter skincare routine",
    }),
    "Biotane · Instagram · Reel #3 — Winter skincare routine",
  );
  assert.equal(
    formatTaskTitle({ clientName: "Biotane", typeName: "Report", seq: 1 }),
    "Biotane · Report #1",
  );
});
