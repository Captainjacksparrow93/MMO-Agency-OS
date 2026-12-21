import { api } from "@/server/api/v1";

export const GET = api(async ({ agent }) => ({
  id: agent.id,
  name: agent.name,
  scopes: agent.scopes,
}));
