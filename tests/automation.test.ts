import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesEvent, signBody, verifySignature } from "../src/server/domain/webhook/sign.ts";
import { generateApiKey, hashApiKey, readApiKey } from "../src/server/domain/agent/keys.ts";
import {
  DEFAULT_PREFS,
  notificationsFor,
  parsePrefs,
  wants,
  type EventInput,
} from "../src/server/domain/notify/rules.ts";

test("webhook signatures verify and reject tampering, wrong secrets and replays", () => {
  const body = JSON.stringify({ id: "evt_1", type: "task.created" });
  const sig = signBody("whsec_test", body, 1_800_000_000);
  assert.match(sig, /^t=1800000000,v1=[0-9a-f]{64}$/);
  assert.equal(verifySignature("whsec_test", body, sig, 300, 1_800_000_100), true);
  assert.equal(
    verifySignature("whsec_test", body + " ", sig, 300, 1_800_000_100),
    false,
    "body changed",
  );
  assert.equal(
    verifySignature("whsec_other", body, sig, 300, 1_800_000_100),
    false,
    "wrong secret",
  );
  assert.equal(verifySignature("whsec_test", body, sig, 300, 1_800_001_000), false, "too old");
});

test("event patterns", () => {
  assert.equal(matchesEvent(["*"], "task.created"), true);
  assert.equal(matchesEvent(["task.*"], "task.status_changed"), true);
  assert.equal(matchesEvent(["task.*"], "taskboard.x"), false);
  assert.equal(
    matchesEvent(["notification.created", "client.health_changed"], "client.health_changed"),
    true,
  );
  assert.equal(matchesEvent([], "task.created"), false);
});

test("API keys: generated, hashed, read from headers", () => {
  const { key, hash, prefix } = generateApiKey();
  assert.match(key, /^mos_live_[\w-]{32}$/);
  assert.equal(hashApiKey(key), hash);
  assert.ok(key.startsWith(prefix));
  const h = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] ?? null });
  assert.equal(readApiKey(h({ authorization: `Bearer ${key}` })), key);
  assert.equal(readApiKey(h({ "x-api-key": key })), key);
  assert.equal(readApiKey(h({ authorization: "Bearer nope" })), null);
});

const base: EventInput = {
  type: "",
  actorId: "pm1",
  payload: {},
  task: {
    code: "BIO-2701-RL-03",
    title: "Reel #3",
    assigneeId: "u1",
    executionPmId: "pm1",
    commsPmId: "pm2",
  },
  executionPms: ["pm1", "pm9"],
  commsPms: ["pm2"],
};

test("notification routing", () => {
  assert.deepEqual(
    notificationsFor({ ...base, type: "task.assigned", payload: { assigneeId: "u2" } }).map((n) => [
      n.userId,
      n.kind,
    ]),
    [["u2", "assigned"]],
  );
  assert.deepEqual(
    notificationsFor({
      ...base,
      type: "comment.created",
      actorId: "u1",
      payload: { mentions: ["u1", "pm1"] },
    }).map((n) => n.userId),
    ["pm1"],
    "never notify yourself",
  );
  assert.deepEqual(
    notificationsFor({
      ...base,
      type: "task.submitted",
      actorId: "u1",
      payload: { reviewStage: "INTERNAL" },
    }).map((n) => [n.userId, n.kind]),
    [["pm1", "review"]],
  );
  assert.deepEqual(
    notificationsFor({
      ...base,
      type: "task.submitted",
      actorId: "pm1",
      payload: { reviewStage: "CLIENT" },
    }).map((n) => [n.userId, n.kind]),
    [["pm2", "client_review"]],
  );
  const noPm = { ...base, actorId: "u1", task: { ...base.task!, executionPmId: null } };
  assert.deepEqual(
    notificationsFor({ ...noPm, type: "task.submitted", payload: { reviewStage: "INTERNAL" } }).map(
      (n) => n.userId,
    ),
    ["pm1", "pm9"],
    "falls back to all execution PMs",
  );
  assert.deepEqual(
    notificationsFor({ ...base, type: "task.status_changed", payload: { to: "REVISION" } }).map(
      (n) => [n.userId, n.kind],
    ),
    [["u1", "revision"]],
  );
  assert.deepEqual(
    notificationsFor({ ...base, type: "task.status_changed", payload: { to: "APPROVED" } }),
    [],
  );
});

test("preferences", () => {
  const p = parsePrefs({ kinds: { spilled: false }, channels: { whatsapp: true } });
  assert.equal(p.kinds.assigned, true);
  assert.equal(p.kinds.spilled, false);
  assert.deepEqual(p.channels, { email: true, whatsapp: true });
  assert.equal(wants(p, "spilled"), false);
  assert.equal(wants(p, "digest"), true);
  assert.equal(
    wants({ ...DEFAULT_PREFS, channels: { email: false, whatsapp: false } }, "assigned"),
    false,
  );
});
