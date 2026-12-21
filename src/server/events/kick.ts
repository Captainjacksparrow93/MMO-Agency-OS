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
      await dispatchPendingEvents(50);
    } catch (err) {
      console.error("[events] dispatch after action failed", err);
    }
  });
}
