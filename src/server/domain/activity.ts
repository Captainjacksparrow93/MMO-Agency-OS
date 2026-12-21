import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { TaskStatus } from "@/generated/prisma/enums";
import type { DbOrTx } from "@/server/db";
import { actorRef, type Actor } from "./actor";

export type ActivityInput = {
  entityType: "task" | "client" | "sop" | "user" | "plan" | "setting" | "report";
  entityId: string;
  action: string;
  fromStatus?: TaskStatus;
  toStatus?: TaskStatus;
  data?: Prisma.InputJsonValue;
  note?: string;
};

/** Append to the audit log. Use the same tx as the change. */
export async function logActivity(tx: DbOrTx, actor: Actor, input: ActivityInput) {
  await tx.activityLog.create({
    data: {
      ...actorRef(actor),
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      data: input.data,
      note: input.note,
    },
  });
}

/** Bulk variant for batch operations. */
export async function logActivities(tx: DbOrTx, actor: Actor, inputs: ActivityInput[]) {
  if (!inputs.length) return;
  await tx.activityLog.createMany({
    data: inputs.map((input) => ({
      ...actorRef(actor),
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      data: input.data,
      note: input.note,
    })),
  });
}

export async function listActivity(
  tx: DbOrTx,
  entityType: ActivityInput["entityType"],
  entityId: string,
  take = 50,
) {
  return tx.activityLog.findMany({
    where: { entityType, entityId },
    orderBy: { createdAt: "desc" },
    take,
  });
}
