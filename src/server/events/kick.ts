import "server-only";
import { after } from "next/server";
import { dispatchPendingEvents } from "./dispatcher";
import { registerHandlers } from "./handlers";

/**
 * Process the outbox right after the response is sent (best effort). The
 * daily cron runs the same dispatcher, so nothing is lost if this is cut short.
 */
export function kickDispatcher() {
  registerHandlers();
  after(async () => {
    try {
      // A few rounds: handlers can emit follow-up events (e.g. notification.created).
      for (let i = 0; i < 3; i++) {
        const r = await dispatchPendingEvents(50, { freshOnly: i > 0 });
        if (!r.picked) break;
      }
    } catch (err) {
      console.error("[events] dispatch after action failed", err);
    }
  });
}
