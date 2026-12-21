import Link from "next/link";
import { ArrowDown, Building2, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ClientLogo } from "@/components/ui/client-logo";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";
import { AssigneeTag } from "@/components/ui/avatar";
import { ClearFilters, UrlSearch, UrlSelect } from "@/components/filters/url-controls";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { listClients, listPmCandidates, type ClientRow } from "@/server/domain/client/queries";
import { formatDate } from "@/lib/date";
import { cn } from "@/lib/utils";
import { HealthBadge } from "@/components/health/health-ui";
import { latestScores } from "@/server/domain/health/service";
import { CLIENT_STATUS_LABEL, CLIENT_STATUS_TONE as STATUS_TONE } from "@/lib/labels";

export const metadata = { title: "Clients" };

const SORTS: Record<string, { label: string; fn: (a: ClientRow, b: ClientRow) => number }> = {
  name: { label: "Name", fn: (a, b) => a.name.localeCompare(b.name) },
  overdue: { label: "Overdue", fn: (a, b) => b.overdue - a.overdue },
  pending: { label: "Pending", fn: (a, b) => b.pending - a.pending },
  deliverables: {
    label: "Deliverables",
    fn: (a, b) => (a.deliverablesPct ?? 101) - (b.deliverablesPct ?? 101),
  },
  publish: {
    label: "Next publish",
    fn: (a, b) => (a.nextPublish ?? "9999").localeCompare(b.nextPublish ?? "9999"),
  },
};

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  const user = await requirePermission("client.view");
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const [all, pms, health] = await Promise.all([
    listClients(user),
    listPmCandidates(),
    latestScores(),
  ]);

  const q = get("q").toLowerCase();
  const status = get("status");
  const pm = get("pm");
  const sort = SORTS[get("sort")] ? get("sort") : "name";
  const clients = all
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q))
    .filter((c) => !status || c.status === status)
    .filter((c) => !pm || c.executionPm?.id === pm || c.commsPm?.id === pm)
    .sort(SORTS[sort]!.fn);

  const pmOptions = [
    ...new Map([...pms.execution, ...pms.comms].map((u) => [u.id, u])).values(),
  ].map((u) => ({
    value: u.id,
    label: u.name,
  }));
  const sortHref = (k: string) => {
    const p = new URLSearchParams(
      Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][],
    );
    p.set("sort", k);
    return `/clients?${p}`;
  };
  const month = all[0]?.month;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
          <p className="text-fg-muted text-sm">
            {all.length} clients · numbers for{" "}
            {month ? formatDate(`${month}-01`).slice(3) : "this month"}
          </p>
        </div>
        {can(user, "client.create") && (
          <Button asChild>
            <Link href="/clients/new">
              <Plus /> New client
            </Link>
          </Button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <UrlSearch placeholder="Search name or code" />
        <UrlSelect
          name="status"
          label="Any status"
          options={Object.entries(CLIENT_STATUS_LABEL).map(([value, label]) => ({ value, label }))}
        />
        <UrlSelect name="pm" label="Any PM" options={pmOptions} />
        <ClearFilters keep={["sort"]} />
      </div>

      {clients.length === 0 ? (
        <EmptyState icon={Building2} title="No clients match">
          Try clearing the filters.
        </EmptyState>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-fg-subtle border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <Th href={sortHref("name")} active={sort === "name"}>
                    Client
                  </Th>
                  <th className="px-3 py-3 font-medium">Tasks</th>
                  <Th href={sortHref("pending")} active={sort === "pending"}>
                    Pending
                  </Th>
                  <Th href={sortHref("overdue")} active={sort === "overdue"}>
                    Overdue
                  </Th>
                  <th className="px-3 py-3 font-medium">Revision</th>
                  <th className="px-3 py-3 font-medium">Spilled</th>
                  <Th href={sortHref("deliverables")} active={sort === "deliverables"}>
                    Deliverables
                  </Th>
                  <th className="px-3 py-3 font-medium">Health</th>
                  <th className="px-3 py-3 font-medium">PMs</th>
                  <Th href={sortHref("publish")} active={sort === "publish"}>
                    Next publish
                  </Th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr
                    key={c.id}
                    className="border-border hover:bg-surface-hover/60 border-b last:border-0"
                  >
                    <td className="px-4 py-3">
                      <Link href={`/clients/${c.code}`} className="group flex items-center gap-3">
                        <ClientLogo client={c} />
                        <div className="min-w-0">
                          <p className="group-hover:text-accent font-medium">{c.name}</p>
                          <p className="text-fg-subtle flex items-center gap-1.5 text-[11px]">
                            <span className="font-mono">{c.code}</span>
                            <Badge tone={STATUS_TONE[c.status]}>
                              {CLIENT_STATUS_LABEL[c.status]}
                            </Badge>
                            {c.packageDescription && (
                              <span className="truncate">{c.packageDescription}</span>
                            )}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <Num v={c.total} />
                    <Num v={c.pending} />
                    <Num v={c.overdue} tone={c.overdue ? "text-danger" : undefined} />
                    <Num v={c.revision} tone={c.revision ? "text-status-revision" : undefined} />
                    <Num v={c.spilled} tone={c.spilled ? "text-warning" : undefined} />
                    <td className="w-40 px-3 py-3">
                      {c.deliverablesPct === null ? (
                        <span className="text-fg-subtle text-xs">No plan</span>
                      ) : (
                        <div className="space-y-1">
                          <ProgressBar value={c.deliverablesPct} />
                          <p className="text-fg-subtle tabular font-mono text-[10px]">
                            {c.delivered}/{c.planned} · {c.deliverablesPct}%
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <HealthBadge
                        score={health.get(c.id)?.score ?? null}
                        band={health.get(c.id)?.band ?? null}
                        size="sm"
                      />
                    </td>
                    <td className="space-y-1 px-3 py-3">
                      {c.executionPm && <AssigneeTag user={c.executionPm} />}
                      {c.commsPm && <AssigneeTag user={c.commsPm} />}
                    </td>
                    <td className="text-fg-muted tabular px-3 py-3 font-mono text-xs">
                      {c.nextPublish ? formatDate(c.nextPublish) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Mobile / tablet cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {clients.map((c) => (
              <Link key={c.id} href={`/clients/${c.code}`}>
                <Card interactive className="space-y-3 p-4">
                  <div className="flex items-center gap-3">
                    <ClientLogo client={c} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{c.name}</p>
                      <p className="text-fg-subtle font-mono text-[11px]">{c.code}</p>
                    </div>
                    <Badge tone={STATUS_TONE[c.status]}>{CLIENT_STATUS_LABEL[c.status]}</Badge>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <Mini label="Tasks" v={c.total} />
                    <Mini label="Pending" v={c.pending} />
                    <Mini
                      label="Overdue"
                      v={c.overdue}
                      tone={c.overdue ? "text-danger" : undefined}
                    />
                    <Mini
                      label="Spilled"
                      v={c.spilled}
                      tone={c.spilled ? "text-warning" : undefined}
                    />
                  </div>
                  {c.deliverablesPct !== null && <ProgressBar value={c.deliverablesPct} />}
                </Card>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Th({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <th className="px-3 py-3 font-medium first:px-4">
      <Link
        href={href}
        scroll={false}
        className={cn("hover:text-fg inline-flex items-center gap-1", active && "text-fg")}
      >
        {children}
        {active && <ArrowDown className="size-3" aria-hidden />}
      </Link>
    </th>
  );
}

function Num({ v, tone }: { v: number; tone?: string }) {
  return (
    <td
      className={cn(
        "tabular px-3 py-3 font-mono text-sm",
        tone ?? (v ? "text-fg" : "text-fg-subtle"),
      )}
    >
      {v}
    </td>
  );
}

function Mini({ label, v, tone }: { label: string; v: number; tone?: string }) {
  return (
    <div>
      <p className={cn("tabular font-mono text-lg", tone)}>{v}</p>
      <p className="text-fg-subtle text-[10px]">{label}</p>
    </div>
  );
}
