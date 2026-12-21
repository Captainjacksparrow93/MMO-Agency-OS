import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, History } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SopEditor } from "@/components/sops/sop-editor";
import { requirePermission } from "@/server/auth/session";
import { DomainError } from "@/server/domain/errors";
import { getSop } from "@/server/domain/sop/service";
import { parseSnapshot, versionChanges } from "@/server/domain/sop/diff";
import { getTaskFormOptions } from "@/server/domain/task/queries";
import { formatDateTime } from "@/lib/date";

export const metadata = { title: "SOP" };

export default async function SopPage({ params }: PageProps<"/sops/[id]">) {
  const { id } = await params;
  const user = await requirePermission("sop.view");
  const sop = await getSop(user, id).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const opts = await getTaskFormOptions();
  const versions = sop.versions.map((v, i) => {
    const snap = parseSnapshot(v.snapshot);
    const prev = sop.versions[i + 1] ? parseSnapshot(sop.versions[i + 1]!.snapshot) : null;
    return { ...v, snap, changes: versionChanges(prev, snap) };
  });
  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-5">
        <Link
          href={sop.client ? `/clients/${sop.client.code}` : "/sops"}
          className="text-fg-muted hover:text-fg inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-4" /> {sop.client ? sop.client.name : "SOPs"}
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{sop.title}</h1>
          <p className="text-fg-muted text-sm">
            Version {sop.version}
            {sop.openTasks > 0 &&
              ` · used by ${sop.openTasks} open task${sop.openTasks === 1 ? "" : "s"} (they'll see "SOP updated — Pull latest" after you save)`}
          </p>
        </div>
        <SopEditor
          key={sop.version}
          readOnly={!sop.canEdit}
          clients={opts.clients}
          types={opts.types}
          initial={{
            sopId: sop.id,
            kind: sop.kind,
            clientId: sop.clientId ?? undefined,
            title: sop.title,
            taskTypes: sop.taskTypes,
            platforms: sop.platforms,
            isActive: sop.isActive,
            items: sop.items.map((i) => ({
              id: i.id,
              text: i.text,
              isRequired: i.isRequired,
              phase: i.phase,
              helpUrl: i.helpUrl ?? "",
            })),
          }}
        />
      </div>
      <Card className="h-fit lg:sticky lg:top-20" data-testid="sop-history">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="size-4" /> History
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            {versions.map((v) => (
              <li key={v.id} className="space-y-1">
                <p className="flex items-center gap-2 text-xs">
                  <span className="text-accent font-mono">v{v.version}</span>
                  {v.changedBy && <Avatar user={v.changedBy} size="xs" />}
                  <span className="font-medium">{v.changedBy?.name ?? "System"}</span>
                  <span className="text-fg-subtle font-mono">{formatDateTime(v.createdAt)}</span>
                </p>
                {v.snap.changeNote && (
                  <p className="text-fg text-xs italic">“{v.snap.changeNote}”</p>
                )}
                <ul className="text-fg-muted space-y-0.5 text-xs">
                  {v.changes.map((c, i) => (
                    <li key={i}>· {c}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
