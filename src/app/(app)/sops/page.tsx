import Link from "next/link";
import { ClipboardCheck, Eye, ListChecks, Plus, ShieldAlert } from "lucide-react";
import type { Platform } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ClearFilters, UrlSearch, UrlSelect } from "@/components/filters/url-controls";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { listSops } from "@/server/domain/sop/service";
import { getTaskFormOptions } from "@/server/domain/task/queries";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { formatDateTime } from "@/lib/date";
import { cn } from "@/lib/utils";

export const metadata = { title: "SOPs" };

export default async function SopsPage({ searchParams }: PageProps<"/sops">) {
  const user = await requirePermission("sop.view");
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const kind =
    get("kind") === "STANDARD" || get("kind") === "CLIENT"
      ? (get("kind") as "STANDARD" | "CLIENT")
      : undefined;
  const active =
    get("active") === "1" || get("active") === "0" ? (get("active") as "1" | "0") : undefined;
  const platform =
    get("platform") && get("platform")! in PLATFORM_LABELS
      ? (get("platform") as Platform)
      : undefined;
  const [sops, opts] = await Promise.all([
    listSops(user, {
      kind,
      client: get("client"),
      type: get("type"),
      platform,
      active,
      q: get("q"),
    }),
    getTaskFormOptions(),
  ]);
  const typeName = Object.fromEntries(opts.types.map((t) => [t.code, t.name]));

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">SOPs & Client Instructions</h1>
          <p className="text-fg-muted text-sm">
            The checklists that gate every submission. Every save is a new version.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" asChild>
            <Link href="/sops/preview">
              <Eye /> Preview checklist
            </Link>
          </Button>
          {can(user, "sop.manageClient") && (
            <Button variant="secondary" asChild>
              <Link href="/sops/new?kind=CLIENT">
                <ShieldAlert /> New client instructions
              </Link>
            </Button>
          )}
          {can(user, "sop.manageStandard") && (
            <Button asChild>
              <Link href="/sops/new?kind=STANDARD">
                <Plus /> New SOP
              </Link>
            </Button>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <UrlSearch placeholder="Search titles" />
        <UrlSelect
          name="kind"
          label="Both kinds"
          options={[
            { value: "STANDARD", label: "Standard SOPs" },
            { value: "CLIENT", label: "Client Instructions" },
          ]}
        />
        <UrlSelect
          name="client"
          label="Any client"
          options={opts.clients.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }))}
        />
        <UrlSelect
          name="type"
          label="Any type"
          options={opts.types.map((t) => ({ value: t.code, label: t.name }))}
        />
        <UrlSelect
          name="platform"
          label="Any platform"
          options={Object.entries(PLATFORM_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <UrlSelect
          name="active"
          label="Active + inactive"
          options={[
            { value: "1", label: "Active" },
            { value: "0", label: "Inactive" },
          ]}
        />
        <ClearFilters keep={[]} />
      </div>

      {sops.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No SOPs match" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {sops.map((s) => (
            <Link key={s.id} href={`/sops/${s.id}`} data-testid="sop-card">
              <Card
                interactive
                className={cn(
                  "h-full space-y-2 p-4",
                  s.kind === "CLIENT" && "border-warning/25",
                  !s.isActive && "opacity-60",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{s.title}</p>
                  <span className="text-fg-subtle shrink-0 font-mono text-[11px]">
                    v{s.version}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {s.kind === "CLIENT" ? (
                    <Badge tone="warning">
                      <ShieldAlert /> {s.client?.code} client instructions
                    </Badge>
                  ) : (
                    <Badge tone="accent">
                      <ListChecks /> Standard
                    </Badge>
                  )}
                  {!s.isActive && <Badge tone="danger">Inactive</Badge>}
                  <Badge>
                    {s.taskTypes.length
                      ? s.taskTypes.map((t) => typeName[t] ?? t).join(", ")
                      : "All types"}
                  </Badge>
                  <Badge>
                    {s.platforms.length
                      ? s.platforms.map((p) => PLATFORM_LABELS[p]).join(", ")
                      : "All platforms"}
                  </Badge>
                </div>
                <p className="text-fg-subtle text-xs">
                  {s.submitItems} assignee item{s.submitItems === 1 ? "" : "s"}
                  {s.reviewItems > 0 &&
                    ` · ${s.reviewItems} reviewer item${s.reviewItems === 1 ? "" : "s"}`}
                  {s.lastChange &&
                    ` · updated ${formatDateTime(s.lastChange.createdAt)}${s.lastChange.changedBy ? ` by ${s.lastChange.changedBy.name}` : ""}`}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
