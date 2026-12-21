import Link from "next/link";
import { ArrowLeft, ListChecks, ShieldAlert } from "lucide-react";
import type { Platform } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { UrlSelect } from "@/components/filters/url-controls";
import { requirePermission } from "@/server/auth/session";
import { previewChecklist } from "@/server/domain/sop/service";
import { getTaskFormOptions } from "@/server/domain/task/queries";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";

export const metadata = { title: "Preview checklist" };

export default async function PreviewPage({ searchParams }: PageProps<"/sops/preview">) {
  const user = await requirePermission("sop.view");
  const sp = await searchParams;
  const opts = await getTaskFormOptions();
  const client = opts.clients.find((c) => c.code === sp.client);
  const type = opts.types.find((t) => t.code === sp.type);
  const platform =
    typeof sp.platform === "string" && sp.platform in PLATFORM_LABELS
      ? (sp.platform as Platform)
      : null;
  const sops = type
    ? await previewChecklist(user, { clientId: client?.id, typeCode: type.code, platform })
    : [];
  const count = sops.reduce((a, s) => a + s.items.length, 0);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link
        href="/sops"
        className="text-fg-muted hover:text-fg inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" /> SOPs
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Preview checklist</h1>
        <p className="text-fg-muted text-sm">
          What a new task would get, from the current SOP versions.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <UrlSelect
          name="client"
          label="No client (Standard only)"
          options={opts.clients.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }))}
        />
        <UrlSelect
          name="type"
          label="Pick a type"
          options={opts.types.map((t) => ({ value: t.code, label: t.name }))}
        />
        <UrlSelect
          name="platform"
          label="No platform"
          options={Object.entries(PLATFORM_LABELS).map(([value, label]) => ({ value, label }))}
        />
      </div>
      {!type ? (
        <EmptyState icon={ListChecks} title="Pick a task type to preview" />
      ) : sops.length === 0 ? (
        <EmptyState icon={ListChecks} title="No SOP applies to this combination" />
      ) : (
        <div className="space-y-4" data-testid="preview">
          <p className="text-fg-muted text-sm">
            {count} item{count === 1 ? "" : "s"} from {sops.length} source
            {sops.length === 1 ? "" : "s"}
          </p>
          {sops.map((s) => (
            <Card
              key={s.id}
              className={s.kind === "CLIENT" ? "border-warning/30 bg-warning/[0.04]" : undefined}
            >
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {s.kind === "CLIENT" ? (
                    <ShieldAlert className="text-warning size-4" />
                  ) : (
                    <ListChecks className="text-accent size-4" />
                  )}
                  <Link href={`/sops/${s.id}`} className="hover:text-accent">
                    {s.title}
                  </Link>
                  <span className="text-fg-subtle font-mono text-[11px]">v{s.version}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1.5 text-sm">
                  {s.items.map((i) => (
                    <li key={i.id} className="flex items-start gap-2">
                      <span className="text-fg-subtle mt-0.5">☐</span>
                      <span className="flex-1">{i.text}</span>
                      {!i.isRequired && <Badge>optional</Badge>}
                      {i.phase === "REVIEW" && <Badge tone="violet">reviewer</Badge>}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
