import "@/server/jobs";
import { NextResponse } from "next/server";
import { getCronJob, isAuthorizedCronRequest } from "@/server/adapters/cron";

export async function GET(req: Request, ctx: RouteContext<"/api/cron/[job]">) {
  if (!isAuthorizedCronRequest(req))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { job } = await ctx.params;
  const run = getCronJob(job);
  if (!run) return NextResponse.json({ error: `unknown job: ${job}` }, { status: 404 });
  const startedAt = Date.now();
  const result = await run();
  return NextResponse.json({ job, ok: true, ms: Date.now() - startedAt, result });
}
