import { withParams } from "@/server/api/v1";
import { apiTaskDetail } from "@/server/api/serialize";
import { getTaskDetail } from "@/server/domain/task/queries";

export const GET = withParams<{ code: string }>(async ({ agent }, { code }) =>
  apiTaskDetail(await getTaskDetail(agent, code)),
);
