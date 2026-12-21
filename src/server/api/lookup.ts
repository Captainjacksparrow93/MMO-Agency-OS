import "server-only";
import { db } from "@/server/db";
import { notFound } from "@/server/domain/errors";

/** Task codes are the public identifier in the API; domain functions take ids. */
export async function taskIdByCode(code: string) {
  const t = await db.task.findFirst({
    where: { code: code.toUpperCase(), deletedAt: null },
    select: { id: true },
  });
  if (!t) throw notFound("Task");
  return t.id;
}

export async function clientIdByCode(code: string) {
  const c = await db.client.findFirst({
    where: { code: code.toUpperCase(), deletedAt: null },
    select: { id: true },
  });
  if (!c) throw notFound("Client");
  return c.id;
}
