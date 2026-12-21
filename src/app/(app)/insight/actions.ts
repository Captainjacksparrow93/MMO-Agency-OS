"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action";
import { recalcHealth, saveHealthConfig, setHealthManual } from "@/server/domain/health/service";
import { saveReport } from "@/server/domain/report/service";
import { searchEverything } from "@/server/domain/search";
import { assertCan } from "@/server/auth/permissions";

const done = <T>(res: Awaited<ReturnType<typeof runAction<T>>>) => {
  if (res.ok) revalidatePath("/", "layout");
  return res;
};

export async function setHealthManualAction(input: unknown) {
  return done(await runAction((u) => setHealthManual(u, input), "Health updated"));
}

export async function recalcHealthAction(input: { clientId: string; month: string }) {
  return done(
    await runAction(async (u) => {
      assertCan(u, "health.view");
      return recalcHealth(String(input.clientId), String(input.month), u).then((s) => ({
        score: s.score,
      }));
    }, "Recalculated"),
  );
}

export async function saveHealthConfigAction(input: unknown) {
  return done(
    await runAction(
      (u) => saveHealthConfig(u, input),
      "Health settings saved; scores recalculated",
    ),
  );
}

export async function saveReportAction(input: unknown) {
  return done(
    await runAction(
      (u) => saveReport(u, input),
      (d) => `Report saved as version ${d.version}`,
    ),
  );
}

export async function searchAction(q: string) {
  return runAction((u) => searchEverything(u, String(q ?? "")));
}
