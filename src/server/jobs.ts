import "server-only";
import { registerCronJob } from "@/server/adapters/cron";
import { dispatchPendingEvents } from "@/server/events/dispatcher";
import { runDailySpilloverDetection } from "@/server/domain/task/spillover";

/**
 * Registry of scheduled jobs (GET /api/cron/{name} with the cron secret).
 * Phase 4 adds health-score; Phase 5 adds daily-digest.
 */
registerCronJob("dispatch-events", async () => dispatchPendingEvents());
registerCronJob("spillover-detection", async () => runDailySpilloverDetection());
/** One daily entry point (Vercel Hobby allows a single daily cron). */
registerCronJob("daily", async () => ({
  spillover: await runDailySpilloverDetection(),
  events: await dispatchPendingEvents(),
}));
