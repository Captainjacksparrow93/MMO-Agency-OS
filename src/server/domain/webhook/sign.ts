/**
 * Webhook signing (PURE, node:crypto only). Receivers (n8n, agents) verify:
 *
 *   X-Monk-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, `${t}.${body}`)>
 *
 * Including the timestamp lets receivers reject replays (e.g. older than 5 min).
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function signBody(
  secret: string,
  body: string,
  timestamp = Math.floor(Date.now() / 1000),
): string {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

export function verifySignature(
  secret: string,
  body: string,
  header: string,
  toleranceSec = 300,
  now = Math.floor(Date.now() / 1000),
): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((p) => p.split("=", 2) as [string, string]),
  );
  const t = Number(parts.t);
  if (!t || !parts.v1 || Math.abs(now - t) > toleranceSec) return false;
  const expected = Buffer.from(signBody(secret, body, t).split("v1=")[1]!, "hex");
  const given = Buffer.from(parts.v1, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function newSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

/** "*" = everything, "task.*" = a family, otherwise an exact event type. */
export function matchesEvent(patterns: string[], type: string): boolean {
  return patterns.some(
    (p) => p === "*" || p === type || (p.endsWith(".*") && type.startsWith(p.slice(0, -1))),
  );
}
