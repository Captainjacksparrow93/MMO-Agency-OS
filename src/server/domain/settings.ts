import "server-only";
import { cache } from "react";
import { db } from "@/server/db";

/** Read a JSON setting with a typed fallback (cached per request). */
export const getSetting = cache(async <T>(key: string, fallback: T): Promise<T> => {
  const row = await db.setting.findUnique({ where: { key } });
  return (row?.value as T | undefined) ?? fallback;
});

export type Holiday = { date: string; name: string };

/** Holiday list; accepts ["2027-01-26", …] or [{ date, name }, …]. */
export async function getHolidays(): Promise<Holiday[]> {
  const raw = await getSetting<unknown[]>("holidays", []);
  return raw
    .map((h) =>
      typeof h === "string"
        ? { date: h, name: "Holiday" }
        : { date: String((h as Holiday).date), name: String((h as Holiday).name ?? "Holiday") },
    )
    .filter((h) => /^\d{4}-\d{2}-\d{2}$/.test(h.date));
}

/** Default posting weekdays per task type (0 = Sunday … 6 = Saturday). */
export async function getRhythmDefaults() {
  return getSetting<Record<string, number[]>>("rhythm.defaults", {});
}

export type SpilloverReasonInfo = { label: string; clientCaused: boolean };
export async function getSpilloverReasons() {
  return getSetting<Record<string, SpilloverReasonInfo>>("spillover.reasons", {});
}
