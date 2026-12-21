import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { DomainError, httpStatus } from "@/server/domain/errors";
import type { AgentActor } from "@/server/domain/actor";
import { authenticateApiKey } from "@/server/domain/agent/service";
import { registerHandlers } from "@/server/events/handlers";
import { kickDispatcher } from "@/server/events/kick";
import { fieldErrors } from "@/lib/schemas/common";

/*
 * /api/v1 (PLAN §11.5): versioned REST for agents and tools. Thin handlers:
 * authenticate the API key → call ONE domain function → JSON. Permissions are
 * the agent's scopes, checked by the same can() as for people; every action is
 * logged with actorType AGENT.
 */

export type ApiCtx = { agent: AgentActor; req: Request; url: URL };

const err = (status: number, code: string, message: string, details?: unknown) =>
  NextResponse.json({ error: { code, message, ...(details ? { details } : {}) } }, { status });

export function api(fn: (ctx: ApiCtx) => Promise<unknown>, opts: { mutates?: boolean } = {}) {
  return async (req: Request) => {
    const agent = await authenticateApiKey(req.headers);
    if (!agent)
      return err(401, "UNAUTHENTICATED", "Send a valid API key: Authorization: Bearer mos_live_…");
    try {
      const data = await fn({ agent, req, url: new URL(req.url) });
      if (opts.mutates) {
        registerHandlers();
        kickDispatcher();
      }
      return NextResponse.json({ data }, { status: opts.mutates ? 201 : 200 });
    } catch (e) {
      if (e instanceof z.ZodError)
        return err(422, "VALIDATION", "Invalid input.", { fieldErrors: fieldErrors(e) });
      if (e instanceof DomainError) return err(httpStatus[e.code], e.code, e.message, e.details);
      if (e instanceof SyntaxError) return err(400, "BAD_JSON", "Body must be JSON.");
      console.error("[api/v1]", e);
      return err(500, "INTERNAL", "Something went wrong.");
    }
  };
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

/** Route params helper for handlers wrapped by api(). */
export function withParams<P>(
  fn: (ctx: ApiCtx, params: P) => Promise<unknown>,
  opts: { mutates?: boolean } = {},
) {
  return async (req: Request, routeCtx: { params: Promise<P> }) => {
    const params = await routeCtx.params;
    return api((ctx) => fn(ctx, params), opts)(req);
  };
}
