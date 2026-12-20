import "server-only";
import { env } from "@/lib/env";

/**
 * Cron adapter. Jobs are plain async functions registered by name and exposed
 * at /api/cron/{name}. Vercel Cron (vercel.json) calls them today; on a VPS a
 * system crontab or a container scheduler calls the same URLs with the secret:
 *
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://app/api/cron/dispatch-events
 */
export type CronJob = () => Promise<Record<string, unknown>>;

const jobs = new Map<string, CronJob>();

export function registerCronJob(name: string, job: CronJob) {
  jobs.set(name, job);
}

export function getCronJob(name: string) {
  return jobs.get(name);
}

export function listCronJobs() {
  return [...jobs.keys()];
}

/** Vercel sends `Authorization: Bearer $CRON_SECRET`. Same header works anywhere. */
export function isAuthorizedCronRequest(req: Request): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return env().NODE_ENV !== "production";
  return req.headers.get("authorization") === `Bearer ${secret}`;
}
