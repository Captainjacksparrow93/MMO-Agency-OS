import "server-only";
import { db } from "@/server/db";
import { can } from "@/server/auth/permissions";
import type { Actor } from "./actor";
import { visibleTaskWhere } from "./task/queries";

/** ⌘K palette search: tasks (by code or title), clients, people. Respects visibility. */
export async function searchEverything(actor: Actor, raw: string) {
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return { tasks: [], clients: [], people: [] };
  const [tasks, clients, people] = await Promise.all([
    can(actor, "task.view")
      ? db.task.findMany({
          where: {
            AND: [
              visibleTaskWhere(actor),
              {
                OR: [
                  { code: { contains: q.toUpperCase() } },
                  { title: { contains: q, mode: "insensitive" } },
                ],
              },
            ],
          },
          orderBy: [{ dueDate: "desc" }],
          take: 8,
          select: { code: true, title: true, status: true },
        })
      : [],
    can(actor, "client.view")
      ? db.client.findMany({
          where: {
            deletedAt: null,
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { code: { contains: q.toUpperCase() } },
            ],
          },
          take: 5,
          select: { code: true, name: true },
        })
      : [],
    can(actor, "workload.view")
      ? db.user.findMany({
          where: {
            isActive: true,
            deletedAt: null,
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q.toLowerCase() } },
            ],
          },
          take: 5,
          select: { id: true, name: true, colour: true, title: true },
        })
      : [],
  ]);
  return { tasks, clients, people };
}
