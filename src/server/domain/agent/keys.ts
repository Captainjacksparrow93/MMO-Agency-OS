/**
 * API keys for agents and external tools (PURE, node:crypto only).
 * Format: mos_live_<32 random chars>. Only a SHA-256 hash is stored (keys are
 * high-entropy, so a fast hash is fine and lets us look the key up directly).
 */
import { createHash, randomBytes } from "node:crypto";

export const KEY_PREFIX = "mos_live_";

export function generateApiKey(): { key: string; hash: string; prefix: string } {
  const key = KEY_PREFIX + randomBytes(24).toString("base64url");
  return { key, hash: hashApiKey(key), prefix: key.slice(0, KEY_PREFIX.length + 6) };
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Pull a key from "Authorization: Bearer mos_live_…" or "X-API-Key". */
export function readApiKey(headers: { get(name: string): string | null }): string | null {
  const auth = headers.get("authorization");
  const raw = auth?.toLowerCase().startsWith("bearer ")
    ? auth.slice(7).trim()
    : headers.get("x-api-key")?.trim();
  return raw && raw.startsWith(KEY_PREFIX) && raw.length >= KEY_PREFIX.length + 20 ? raw : null;
}
