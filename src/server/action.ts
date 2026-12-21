import "server-only";
import { z } from "zod";
import { DomainError } from "@/server/domain/errors";
import { getCurrentUser, type CurrentUser } from "@/server/auth/session";
import { fieldErrors } from "@/lib/schemas/common";

/**
 * Shape every Server Action returns to the UI. Actions are thin: authenticate,
 * call ONE domain function, revalidate, map errors. No business logic here.
 */
export type ActionResult<T = null> =
  | { ok: true; data: T; message?: string }
  | {
      ok: false;
      error: string;
      code?: string;
      fieldErrors?: Record<string, string>;
      details?: unknown;
    };

export async function runAction<T>(
  fn: (user: CurrentUser) => Promise<T>,
  message?: string | ((data: T) => string),
): Promise<ActionResult<T>> {
  const user = await getCurrentUser();
  if (!user)
    return { ok: false, code: "UNAUTHENTICATED", error: "Your session expired. Sign in again." };
  try {
    const data = await fn(user);
    return { ok: true, data, message: typeof message === "function" ? message(data) : message };
  } catch (err) {
    if (err instanceof z.ZodError) {
      return {
        ok: false,
        code: "VALIDATION",
        error: "Check the highlighted fields.",
        fieldErrors: fieldErrors(err),
      };
    }
    if (err instanceof DomainError) {
      const d = err.details as { fieldErrors?: Record<string, string> } | undefined;
      return {
        ok: false,
        code: err.code,
        error: err.message,
        fieldErrors: d?.fieldErrors,
        details: err.details,
      };
    }
    console.error("[action] unexpected error", err);
    return { ok: false, code: "INTERNAL", error: "Something went wrong. Please try again." };
  }
}

/** FormData → plain object (repeated keys become arrays; dotted keys nest one level). */
export function formObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    const value = typeof v === "string" ? v : v.name;
    const [head, sub] = k.split(".", 2) as [string, string | undefined];
    if (sub) {
      const obj = (out[head] ??= {}) as Record<string, unknown>;
      obj[sub] = value;
    } else if (k in out) {
      const prev = out[k];
      out[k] = Array.isArray(prev) ? [...prev, value] : [prev, value];
    } else out[k] = value;
  }
  return out;
}
