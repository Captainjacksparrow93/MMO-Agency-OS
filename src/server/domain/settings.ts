import "server-only";
import { cache } from "react";
import { db } from "@/server/db";

/** Read a JSON setting with a typed fallback (cached per request). */
export const getSetting = cache(async <T>(key: string, fallback: T): Promise<T> => {
  const row = await db.setting.findUnique({ where: { key } });
  return (row?.value as T | undefined) ?? fallback;
});

export async function getHolidays() {
  return getSetting<{ date: string; name: string }[]>("holidays", []);
}
