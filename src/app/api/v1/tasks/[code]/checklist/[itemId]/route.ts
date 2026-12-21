import { body, withParams } from "@/server/api/v1";
import { taskIdByCode } from "@/server/api/lookup";
import { tickChecklistItem } from "@/server/domain/task/service";

/** PATCH { checked: true|false } */
export const PATCH = withParams<{ code: string; itemId: string }>(
  async ({ agent, req }, { code, itemId }) => {
    await tickChecklistItem(agent, {
      ...(await body(req)),
      taskId: await taskIdByCode(code),
      itemId,
    });
    return { ok: true };
  },
  { mutates: true },
);
