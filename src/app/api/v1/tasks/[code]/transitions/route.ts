import { body, withParams } from "@/server/api/v1";
import { taskIdByCode } from "@/server/api/lookup";
import { transitionTask } from "@/server/domain/task/service";

/** POST { transition: "submit" | "approve_internal" | …, note?, publishedUrl?, scheduledAt?, failedItemIds? } */
export const POST = withParams<{ code: string }>(
  async ({ agent, req }, { code }) =>
    transitionTask(agent, { ...(await body(req)), taskId: await taskIdByCode(code) }),
  { mutates: true },
);
