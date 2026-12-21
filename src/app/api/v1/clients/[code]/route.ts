import { withParams } from "@/server/api/v1";
import { getClientByCode, getClientInstructions } from "@/server/domain/client/queries";

export const GET = withParams<{ code: string }>(async ({ agent }, { code }) => {
  const c = await getClientByCode(agent, code);
  const instructions = await getClientInstructions(c.id);
  return {
    code: c.code,
    name: c.name,
    status: c.status,
    industry: c.industry,
    package: c.packageDescription,
    executionPm: c.executionPm?.name ?? null,
    commsPm: c.commsPm?.name ?? null,
    links: { drive: c.driveFolderUrl, ...((c.socialLinks as Record<string, string> | null) ?? {}) },
    instructions: instructions.map((s) => ({
      title: s.title,
      types: s.taskTypes,
      platforms: s.platforms,
      items: s.items.map((i) => i.text),
    })),
  };
});
