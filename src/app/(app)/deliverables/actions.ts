"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action";
import { copyPlan, savePlan, setDefaultPlan } from "@/server/domain/deliverable/service";
import { regenerateShareToken } from "@/server/domain/task/calendar";

const done = <T>(res: Awaited<ReturnType<typeof runAction<T>>>) => {
  if (res.ok) revalidatePath("/", "layout");
  return res;
};

export async function savePlanAction(input: unknown) {
  return done(await runAction((u) => savePlan(u, input), "Plan saved"));
}
export async function copyPlanAction(input: unknown) {
  return done(await runAction((u) => copyPlan(u, input), "Plan copied"));
}
export async function setDefaultPlanAction(input: unknown) {
  return done(await runAction((u) => setDefaultPlan(u, input), "Set as the package default"));
}
export async function regenerateShareLinkAction(clientId: string) {
  return done(
    await runAction(
      (u) => regenerateShareToken(u, clientId),
      "New share link created; the old one stops working",
    ),
  );
}
