import "server-only";
import { registerCronJob } from "@/server/adapters/cron";
import { dispatchPendingEvents } from "@/server/events/dispatcher";

/**
 * Registry of scheduled jobs. Phase 3 adds: spillover-detection, health-score.
 * Phase 5 adds: daily-digest.
 */
registerCronJob("dispatch-events", async () => dispatchPendingEvents());
