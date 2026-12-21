import { body, withParams } from "@/server/api/v1";
import { taskIdByCode } from "@/server/api/lookup";
import { addComment } from "@/server/domain/task/service";

/** POST { body: "…" } — e.g. an SOP-checker agent leaving findings. */
export const POST = withParams<{ code: string }>(
  async ({ agent, req }, { code }) =>
    addComment(agent, { ...(await body(req)), taskId: await taskIdByCode(code) }),
  { mutates: true },
);
