import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientLogo } from "@/components/ui/client-logo";
import { ProgressBar } from "@/components/ui/progress-bar";
import { HealthBadge } from "@/components/health/health-ui";
import { TrackBadge } from "@/components/deliverables/tracker";
import { PrintButton, ReportManualForm } from "@/components/reports/report-tools";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { DomainError } from "@/server/domain/errors";
import { getReportView } from "@/server/domain/report/service";
import { STATUS_META } from "@/server/domain/task/status";
import { formatDate, formatDateTime } from "@/lib/date";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/reports/[code]/[month]">) {
  const { code, month } = await params;
  return { title: `${code.toUpperCase()} report ${month}` };
}

const n = (x: number | undefined) =>
  x === undefined || x === null ? "—" : new Intl.NumberFormat("en-IN").format(x);

export default async function ReportPage({
  params,
  searchParams,
}: PageProps<"/reports/[code]/[month]">) {
  const { code, month } = await params;
  const sp = await searchParams;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) notFound();
  const user = await requirePermission("report.view");
  const view = await getReportView(
    user,
    code,
    month,
    typeof sp.v === "string" ? sp.v : undefined,
  ).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const r = view.auto;
  const m = view.manual;
  const label = formatDate(`${month}-01`).slice(3);
  const billable = r.adhoc.filter((a) => a.billable);
  const clientSpills = r.spillovers.filter((s) => s.clientCaused).length;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Toolbar (not printed) */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={`/clients/${r.client.code}?tab=reports`}
          className="text-fg-muted hover:text-fg inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-4" /> {r.client.name}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {view.versions.length > 0 && (
            <div className="flex flex-wrap gap-1 text-xs">
              <Link
                href={`/reports/${r.client.code}/${month}`}
                className={cn(
                  "rounded-md border px-2 py-1",
                  view.mode === "live" ? "border-accent/50 text-fg" : "border-border text-fg-muted",
                )}
              >
                Live
              </Link>
              {view.versions.map((v) => {
                const ver = (v.data as { version?: number }).version;
                return (
                  <Link
                    key={v.id}
                    href={`/reports/${r.client.code}/${month}?v=${v.id}`}
                    className={cn(
                      "rounded-md border px-2 py-1",
                      sp.v === v.id ? "border-accent/50 text-fg" : "border-border text-fg-muted",
                    )}
                    title={`Saved ${formatDateTime(v.createdAt)}${v.createdBy ? ` by ${v.createdBy.name}` : ""}`}
                  >
                    v{ver}
                  </Link>
                );
              })}
            </div>
          )}
          <PrintButton />
        </div>
      </div>

      {/* The document */}
      <article
        className="glass space-y-6 rounded-[var(--radius-card)] p-6 sm:p-8 print:rounded-none print:border-0 print:p-0"
        data-testid="report"
      >
        <header className="border-border flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <div className="flex items-center gap-4">
            <ClientLogo client={r.client} size="lg" />
            <div>
              <p className="text-fg-subtle font-mono text-xs tracking-wide uppercase">
                Monthly report
              </p>
              <h1 className="text-2xl font-semibold tracking-tight">
                {r.client.name} · {label}
              </h1>
              {r.client.packageDescription && (
                <p className="text-fg-muted text-sm">{r.client.packageDescription}</p>
              )}
            </div>
          </div>
          <div className="text-right">
            <Logo />
            <p className="text-fg-subtle mt-1 text-[11px]">
              {view.mode === "saved"
                ? `Version ${view.version} · ${formatDateTime(view.savedAt!)}${view.savedBy ? ` · ${view.savedBy}` : ""}`
                : `Live · ${formatDateTime(new Date(r.generatedAt))}`}
            </p>
          </div>
        </header>

        {/* KPIs */}
        <section
          className="print-avoid-break grid grid-cols-2 gap-3 sm:grid-cols-5"
          data-testid="report-kpis"
        >
          {[
            [
              "Delivered",
              r.plan ? `${r.plan.delivered}/${r.plan.planned}` : String(r.delivered),
              r.plan ? `${r.plan.pct}% of plan` : "No plan",
            ],
            [
              "On time",
              r.onTime.pct === null ? "—" : `${r.onTime.pct}%`,
              `${r.onTime.onTime} of ${r.onTime.done} delivered`,
            ],
            [
              "Revisions",
              String(r.revisions.client + r.revisions.internal),
              `${r.revisions.client} client · ${r.revisions.internal} internal`,
            ],
            ["Spillovers", String(r.spillovers.length), `${clientSpills} client-caused`],
            ["Ad-hoc", String(r.adhoc.length), `${billable.length} billable`],
          ].map(([k, v, hint]) => (
            <div key={k} className="border-border rounded-xl border p-3">
              <p className="text-fg-subtle text-[11px] uppercase">{k}</p>
              <p className="tabular mt-1 text-2xl font-semibold">{v}</p>
              <p className="text-fg-muted text-[11px]">{hint}</p>
            </div>
          ))}
        </section>

        {r.plan && (
          <section className="print-avoid-break space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              Planned vs delivered <TrackBadge status={r.plan.status} />
              {r.health.score !== null && (
                <span className="ml-auto print:hidden">
                  <HealthBadge score={r.health.score} band={r.health.band} size="sm" />
                </span>
              )}
            </h2>
            <table className="w-full text-sm">
              <tbody>
                {r.plan.lines.map((l) => (
                  <tr key={l.label} className="border-border border-t">
                    <td className="py-2">{l.label}</td>
                    <td className="w-48 py-2">
                      <ProgressBar
                        value={l.delivered}
                        max={l.planned}
                        label={`${l.label} delivered`}
                      />
                    </td>
                    <td className="tabular py-2 pl-3 text-right font-mono text-xs">
                      {l.delivered}/{l.planned}
                      {l.spilled > 0 && (
                        <span className="text-warning"> · {l.spilled} spilled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Published this month ({r.published.length})</h2>
          {r.published.length === 0 ? (
            <p className="text-fg-subtle text-sm">No published posts with links this month.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {r.published.map((p) => (
                  <tr key={p.code} className="border-border border-t">
                    <td className="text-fg-subtle tabular w-24 py-1.5 font-mono text-xs">
                      {formatDate(p.date).slice(0, 6)}
                    </td>
                    <td className="py-1.5">
                      {p.title}{" "}
                      <span className="text-fg-subtle text-xs">
                        · {[p.platform, p.type].filter(Boolean).join(" ")}
                      </span>
                    </td>
                    <td className="py-1.5 text-right">
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent inline-flex items-center gap-1 text-xs hover:underline"
                      >
                        View <ExternalLink className="size-3" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {r.spillovers.length > 0 && (
          <section className="print-avoid-break space-y-2">
            <h2 className="text-sm font-semibold">Spillovers</h2>
            <table className="w-full text-sm">
              <tbody>
                {r.spillovers.map((s) => (
                  <tr key={s.code} className="border-border border-t">
                    <td className="py-1.5">{s.title}</td>
                    <td className="py-1.5 text-xs">
                      <Badge tone={s.clientCaused ? "warning" : "neutral"}>{s.reason}</Badge>
                    </td>
                    <td className="text-fg-muted tabular py-1.5 text-right font-mono text-xs">
                      {s.from ? formatDate(s.from).slice(0, 6) : "—"} →{" "}
                      {formatDate(s.to).slice(0, 6)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {r.adhoc.length > 0 && (
          <section className="print-avoid-break space-y-2">
            <h2 className="text-sm font-semibold">Ad-hoc work</h2>
            <table className="w-full text-sm">
              <tbody>
                {r.adhoc.map((a) => (
                  <tr
                    key={a.code}
                    className={cn("border-border border-t", a.billable && "bg-success/[0.06]")}
                  >
                    <td className="py-1.5">
                      {a.title}{" "}
                      {a.requestedBy && (
                        <span className="text-fg-subtle text-xs">· asked by {a.requestedBy}</span>
                      )}
                    </td>
                    <td className="py-1.5 text-xs">
                      {a.billable ? (
                        <Badge tone="success">Billable</Badge>
                      ) : (
                        <span className="text-fg-subtle">In package</span>
                      )}
                    </td>
                    <td className="text-fg-muted tabular py-1.5 text-right font-mono text-xs">
                      {a.hours ? `${a.hours}h` : ""}
                    </td>
                    <td className="text-fg-subtle py-1.5 pl-3 text-right text-xs">
                      {STATUS_META[a.status].label}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="print-avoid-break space-y-2" data-testid="report-performance">
          <h2 className="text-sm font-semibold">Performance</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ["Reach", n(m.reach)],
              ["Engagements", n(m.engagement)],
              ["Followers gained", n(m.followersGained)],
              ["Ad spend", m.adSpend === undefined ? "—" : `₹${n(m.adSpend)}`],
              ["Leads", n(m.leads)],
            ].map(([k, v]) => (
              <div key={k} className="border-border rounded-xl border p-3">
                <p className="text-fg-subtle text-[11px] uppercase">{k}</p>
                <p className="tabular mt-1 text-xl font-semibold">{v}</p>
              </div>
            ))}
          </div>
          {(m.highlights || m.nextFocus) && (
            <div className="grid gap-4 pt-2 sm:grid-cols-2">
              {m.highlights && (
                <div>
                  <p className="text-fg-subtle text-[11px] uppercase">Highlights</p>
                  <p className="mt-1 text-sm whitespace-pre-wrap">{m.highlights}</p>
                </div>
              )}
              {m.nextFocus && (
                <div>
                  <p className="text-fg-subtle text-[11px] uppercase">Next month</p>
                  <p className="mt-1 text-sm whitespace-pre-wrap">{m.nextFocus}</p>
                </div>
              )}
            </div>
          )}
        </section>
        <footer className="border-border text-fg-subtle border-t pt-3 text-center text-[11px]">
          Prepared by Monk Media One · Ahmedabad
        </footer>
      </article>

      {view.mode === "live" && can(user, "report.manage") && (
        <Card className="print:hidden">
          <CardHeader>
            <CardTitle>Performance numbers & notes</CardTitle>
          </CardHeader>
          <CardContent>
            <ReportManualForm clientId={r.client.id} month={month} initial={m} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
