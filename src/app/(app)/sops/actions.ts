"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action";
import { saveSop } from "@/server/domain/sop/service";

export async function saveSopAction(input: unknown) {
  const res = await runAction(
    (u) => saveSop(u, input),
    (d) =>
      !d.changed
        ? "No changes to save"
        : `Saved as version ${d.version}` +
          (d.flaggedTasks
            ? ` · ${d.flaggedTasks} open task${d.flaggedTasks === 1 ? "" : "s"} flagged to pull latest`
            : ""),
  );
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
