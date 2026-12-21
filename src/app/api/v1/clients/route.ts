import { api } from "@/server/api/v1";
import { listClients } from "@/server/domain/client/queries";

export const GET = api(async ({ agent }) => ({
  clients: (await listClients(agent)).map((c) => ({
    code: c.code,
    name: c.name,
    status: c.status,
    month: c.month,
    tasks: c.total,
    pending: c.pending,
    overdue: c.overdue,
    deliverablesPct: c.deliverablesPct,
    nextPublish: c.nextPublish,
  })),
}));
