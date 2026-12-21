import "server-only";
import { registerCronJob } from "@/server/adapters/cron";
import { dispatchPendingEvents } from "@/server/events/dispatcher";
import { registerHandlers } from "@/server/events/handlers";
import { runDailySpilloverDetection } from "@/server/domain/task/spillover";
import { runDailyHealth } from "@/server/domain/health/service";

/**
 * Registry of scheduled jobs (GET /api/cron/{name} with the cron secret).
 * Phase 5 adds daily-digest.
 */
registerHandlers();
registerCronJob("dispatch-events", async () => dispatchPendingEvents());
registerCronJob("spillover-detection", async () => runDailySpilloverDetection());
registerCronJob("health-score", async () => runDailyHealth());
/** One daily entry point (Vercel Hobby allows a single daily cron). */
registerCronJob("daily", async () => ({
  spillover: await runDailySpilloverDetection(),
  health: await runDailyHealth(),
  events: await dispatchPendingEvents(500),
}));
