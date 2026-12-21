import type { Platform } from "@/generated/prisma/enums";
import { api } from "@/server/api/v1";
import { clientIdByCode } from "@/server/api/lookup";
import { invalid } from "@/server/domain/errors";
import { previewChecklist } from "@/server/domain/sop/service";

/** GET /api/v1/sops/preview?type=RL&platform=INSTAGRAM&client=BIO */
export const GET = api(async ({ agent, url }) => {
  const type = url.searchParams.get("type")?.toUpperCase();
  if (!type) throw invalid("Pass ?type=RL (task type code).");
  const code = url.searchParams.get("client")?.toUpperCase();
  const clientId = code ? await clientIdByCode(code) : undefined;
  const sops = await previewChecklist(agent, {
    clientId,
    typeCode: type,
    platform: (url.searchParams.get("platform") as Platform | null) ?? null,
  });
  return {
    sops: sops.map((s) => ({
      title: s.title,
      kind: s.kind,
      version: s.version,
      items: s.items.map((i) => ({ text: i.text, required: i.isRequired, phase: i.phase })),
    })),
  };
});
