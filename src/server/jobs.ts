import "server-only";
import { registerCronJob } from "@/server/adapters/cron";
import { dispatchPendingEvents } from "@/server/events/dispatcher";
import { registerHandlers } from "@/server/events/handlers";
import { runDailySpilloverDetection } from "@/server/domain/task/spillover";
import { runDailyHealth } from "@/server/domain/health/service";
import { runDailyDigest } from "@/server/domain/notify/service";

/**
 * Registry of scheduled jobs (GET /api/cron/{name} with the cron secret).
 */
registerHandlers();
registerCronJob("dispatch-events", async () => dispatchPendingEvents());
registerCronJob("spillover-detection", async () => runDailySpilloverDetection());
registerCronJob("health-score", async () => runDailyHealth());
registerCronJob("daily-digest", async () => runDailyDigest());
/** One daily entry point (Vercel Hobby allows a single daily cron). */
registerCronJob("daily", async () => ({
  spillover: await runDailySpilloverDetection(),
  health: await runDailyHealth(),
  digest: await runDailyDigest(),
  events: await (async () => {
    // Rounds: handlers emit follow-up events (notifications) that should go out too.
    const total = { picked: 0, processed: 0, failed: 0 };
    for (let i = 0; i < 3; i++) {
      const r = await dispatchPendingEvents(500, { freshOnly: i > 0 });
      total.picked += r.picked;
      total.processed += r.processed;
      total.failed += r.failed;
      if (!r.picked) break;
    }
    return total;
  })(),
}));
