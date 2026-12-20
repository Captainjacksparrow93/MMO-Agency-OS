import "server-only";
import type { Tx } from "@/server/db";
import { formatTaskCode } from "./codes";

/**
 * Atomically reserve the next sequence number for client+month+type and return
 * the task code. Must run inside the transaction that creates the task, so a
 * rolled-back create doesn't burn a number... and concurrent creates never collide.
 */
export async function mintTaskCode(
  tx: Tx,
  args: { clientId: string; clientCode: string; yymm: string; typeCode: string },
) {
  const counter = await tx.taskCodeCounter.upsert({
    where: {
      clientId_yymm_typeCode: { clientId: args.clientId, yymm: args.yymm, typeCode: args.typeCode },
    },
    create: { clientId: args.clientId, yymm: args.yymm, typeCode: args.typeCode, last: 1 },
    update: { last: { increment: 1 } },
  });
  return {
    seq: counter.last,
    code: formatTaskCode({
      clientCode: args.clientCode,
      yymm: args.yymm,
      typeCode: args.typeCode,
      seq: counter.last,
    }),
  };
}
