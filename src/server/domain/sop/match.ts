/**
 * Which SOPs apply to a task (PLAN §4.3). PURE module.
 *
 * A Standard SOP applies to every client; a Client Instruction applies only to
 * its own client. Both can be narrowed by task type and platform. An empty
 * list means "all". A platform-scoped SOP never applies to a task without a
 * platform.
 */
import type { Platform, SopKind } from "../../../generated/prisma/enums.ts";

export type SopScope = {
  kind: SopKind;
  clientId: string | null;
  taskTypes: string[];
  platforms: Platform[];
  isActive: boolean;
};

export type TaskScope = { clientId: string; typeCode: string; platform: Platform | null };

export function sopApplies(sop: SopScope, task: TaskScope): boolean {
  if (!sop.isActive) return false;
  if (sop.kind === "CLIENT" && sop.clientId !== task.clientId) return false;
  if (sop.taskTypes.length > 0 && !sop.taskTypes.includes(task.typeCode)) return false;
  if (
    sop.platforms.length > 0 &&
    (task.platform === null || !sop.platforms.includes(task.platform))
  )
    return false;
  return true;
}

/** Client Instructions sort after Standard SOP items in a task's checklist. */
export const CLIENT_ITEM_ORDER_OFFSET = 100;
