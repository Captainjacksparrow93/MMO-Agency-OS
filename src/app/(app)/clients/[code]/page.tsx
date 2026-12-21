import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  CalendarDays,
  ExternalLink,
  FolderOpen,
  Gauge,
  History,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  ShieldAlert,
  Target,
  Zap,
} from "lucide-react";
import { AssigneeTag, Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientLogo } from "@/components/ui/client-logo";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkTabs } from "@/components/ui/link-tabs";
import { TaskTable } from "@/components/tasks/task-views";
import { SelectionProvider } from "@/components/tasks/spill-dialog";
import { panelHrefs, TaskPanelSlot } from "@/components/tasks/task-panel-slot";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import {
  getClientByCode,
  getClientInstructions,
  getClientNotesAndActivity,
} from "@/server/domain/client/queries";
import { DomainError } from "@/server/domain/errors";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { parseTaskFilters } from "@/server/domain/task/filters";
import { listTasks } from "@/server/domain/task/queries";
import { CLIENT_LINK_LABELS } from "@/lib/schemas/client";
import { formatDate, formatDateTime, monthKey, todayKey } from "@/lib/date";
import { CLIENT_STATUS_LABEL, CLIENT_STATUS_TONE, NOTE_CHANNEL_LABEL } from "@/lib/labels";
import { ArchiveClientButton, NoteForm } from "./client-bits";
import { HealthGauge, Sparkline } from "@/components/health/health-ui";
import { HealthManual, RecalcButton } from "@/components/health/health-manual";
import { getClientHealth } from "@/server/domain/health/service";
import { listClientReports } from "@/server/domain/report/service";
import { CalendarView, monthFromParams } from "@/components/calendar/calendar-view";
import { PlanEditor } from "@/components/deliverables/plan-editor";
import { ShareLink } from "@/components/deliverables/share-link";
import { TrackBadge, TrackerTable } from "@/components/deliverables/tracker";
import { getPlan, getTrackers } from "@/server/domain/deliverable/service";
import { nextMonth, prevMonth } from "@/server/domain/deliverable/schedule";
import { getRhythmDefaults } from "@/server/domain/settings";
import { getTaskFormOptions } from "@/server/domain/task/queries";

const TABS = [
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "deliverables", label: "Deliverables", icon: Target },
  { id: "tasks", label: "Tasks", icon: Zap },
  { id: "reports", label: "Reports", icon: BarChart3 },
  { id: "health", label: "Health", icon: Gauge },
  { id: "notes", label: "Notes & Activity", icon: History },
] as const;

const TASK_SCOPES = [
  { id: "month", label: "This month" },
  { id: "week", label: "This week" },
  { id: "all", label: "All" },
  { id: "adhoc", label: "Ad-hoc" },
] as const;

export async function generateMetadata({ params }: PageProps<"/clients/[code]">) {
  const { code } = await params;
  return { title: code.toUpperCase() };
}

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[code]">) {
  const { code } = await params;
  const sp = await searchParams;
  const user = await requirePermission("client.view");
  const client = await getClientByCode(user, code).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const tab = TABS.some((t) => t.id === sp.tab)
    ? (sp.tab as (typeof TABS)[number]["id"])
    : "calendar";
  const month = monthFromParams(sp);
  const scope = TASK_SCOPES.some((s) => s.id === sp.scope) ? (sp.scope as string) : "month";
  const base = `/clients/${client.code}`;
  const { hrefFor, closeHref } = panelHrefs(base, sp);

  const [instructions, tasks, notes] = await Promise.all([
    getClientInstructions(client.id),
    tab === "tasks"
      ? listTasks(user, parseTaskFilters({ tab: scope, client: client.code, view: "list" }))
      : null,
    tab === "notes" ? getClientNotesAndActivity(user, client.id) : null,
  ]);
  const health =
    tab === "health" && can(user, "health.view") ? await getClientHealth(user, client.id) : null;
  const reports =
    tab === "reports" && can(user, "report.view") ? await listClientReports(user, client.id) : null;
  const deliverables =
    tab === "deliverables"
      ? await Promise.all([
          getPlan(user, client.id, month),
          getTrackers(user, { month, clientId: client.id }),
          getTaskFormOptions(),
          getRhythmDefaults(),
        ])
      : null;
  const drive = (client.driveLinks ?? {}) as Record<string, string>;
  const social = (client.socialLinks ?? {}) as Record<string, string>;
  const phone = client.contactPhone?.replace(/[^\d]/g, "");

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Link
        href="/clients"
        className="text-fg-muted hover:text-fg inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" /> Clients
      </Link>

      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <ClientLogo client={client} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{client.name}</h1>
              <span className="text-accent font-mono text-sm">{client.code}</span>
              <Badge tone={CLIENT_STATUS_TONE[client.status]}>
                {CLIENT_STATUS_LABEL[client.status]}
              </Badge>
            </div>
            <p className="text-fg-muted mt-1 text-sm">
              {[client.industry, client.packageDescription].filter(Boolean).join(" · ") ||
                "No package set"}
              {client.startDate && (
                <span className="text-fg-subtle"> · since {formatDate(client.startDate)}</span>
              )}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span className="text-fg-subtle">Execution PM</span>
              {client.executionPm ? (
                <AssigneeTag user={client.executionPm} />
              ) : (
                <span className="text-warning">—</span>
              )}
              <span className="text-fg-subtle">Client Comms PM</span>
              {client.commsPm ? (
                <AssigneeTag user={client.commsPm} />
              ) : (
                <span className="text-warning">—</span>
              )}
            </div>
            {(client.contactName || phone || client.contactEmail) && (
              <div className="text-fg-muted mt-2 flex flex-wrap items-center gap-3 text-xs">
                {client.contactName && <span className="text-fg">{client.contactName}</span>}
                {phone && (
                  <>
                    <a
                      href={`https://wa.me/${phone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-success inline-flex items-center gap-1"
                    >
                      <MessageCircle className="size-3.5" /> WhatsApp
                    </a>
                    <a
                      href={`tel:${client.contactPhone}`}
                      className="hover:text-fg inline-flex items-center gap-1"
                    >
                      <Phone className="size-3.5" /> {client.contactPhone}
                    </a>
                  </>
                )}
                {client.contactEmail && (
                  <a
                    href={`mailto:${client.contactEmail}`}
                    className="hover:text-fg inline-flex items-center gap-1"
                  >
                    <Mail className="size-3.5" /> {client.contactEmail}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(user, "task.create") && (
            <>
              <Button variant="secondary" size="sm" asChild>
                <Link href={`/tasks/new/adhoc?client=${client.code}`}>
                  <Zap /> Ad-hoc task
                </Link>
              </Button>
              <Button size="sm" asChild>
                <Link href={`/tasks/new?client=${client.code}`}>
                  <Plus /> New tasks
                </Link>
              </Button>
            </>
          )}
          {can(user, "client.edit") && (
            <Button variant="ghost" size="sm" asChild>
              <Link href={`${base}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
          )}
          {can(user, "client.delete") && (
            <ArchiveClientButton clientId={client.id} name={client.name} />
          )}
        </div>
      </header>

      {/* Quick links */}
      {(client.driveFolderUrl ||
        Object.keys(drive).length > 0 ||
        Object.keys(social).length > 0) && (
        <nav aria-label="Quick links" className="flex flex-wrap gap-2">
          {client.driveFolderUrl && (
            <QuickLink href={client.driveFolderUrl} icon={FolderOpen} label="Drive folder" strong />
          )}
          {Object.entries(drive).map(([k, url]) => (
            <QuickLink key={k} href={url} icon={FolderOpen} label={CLIENT_LINK_LABELS[k] ?? k} />
          ))}
          {Object.entries(social).map(([k, url]) => (
            <QuickLink key={k} href={url} icon={ExternalLink} label={CLIENT_LINK_LABELS[k] ?? k} />
          ))}
        </nav>
      )}

      {/* Client Instructions — always visible */}
      <Card className="border-warning/25 bg-warning/[0.04]" data-testid="client-instructions-panel">
        <CardHeader>
          <CardTitle className="text-warning flex items-center gap-2">
            <ShieldAlert className="size-4" /> Client instructions
          </CardTitle>
          {can(user, "sop.manageClient") && (
            <Button size="sm" variant="ghost" asChild>
              <Link href={`/sops/new?kind=CLIENT&client=${client.code}`}>
                <Plus /> Add
              </Link>
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {instructions.length === 0 ? (
            <p className="text-fg-subtle text-sm">No client-specific rules yet.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {instructions.map((sop) => (
                <div key={sop.id}>
                  <p className="text-fg-muted mb-1.5 text-xs font-medium">
                    <Link
                      href={`/sops/${sop.id}`}
                      className="hover:text-fg underline-offset-2 hover:underline"
                    >
                      {sop.title}
                    </Link>
                    {(sop.taskTypes.length > 0 || sop.platforms.length > 0) && (
                      <span className="text-fg-subtle">
                        {" "}
                        · only{" "}
                        {[...sop.taskTypes, ...sop.platforms.map((p) => PLATFORM_LABELS[p])].join(
                          ", ",
                        )}
                      </span>
                    )}
                  </p>
                  <ul className="space-y-1">
                    {sop.items.map((i) => (
                      <li key={i.id} className="flex items-start gap-2 text-sm">
                        <span className="bg-warning mt-2 size-1.5 shrink-0 rounded-full" /> {i.text}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <LinkTabs
        active={tab}
        items={TABS.map((t) => ({
          id: t.id,
          href: `${base}?tab=${t.id}`,
          label: (
            <>
              <t.icon className="size-3.5" /> {t.label}
            </>
          ),
        }))}
      />

      {tab === "calendar" && (
        <CalendarView user={user} basePath={base} sp={sp} filters={{ month, client: client.code }}>
          {can(user, "client.edit") && (
            <ShareLink
              clientId={client.id}
              path={`/share/${client.shareToken}?month=${month}`}
              canReset={can(user, "client.edit")}
            />
          )}
        </CalendarView>
      )}

      {tab === "deliverables" &&
        deliverables &&
        (() => {
          const [planData, trackers, opts, rhythm] = deliverables;
          const tracker = trackers[0];
          const label = formatDate(`${month}-01`).slice(3);
          const monthHref = (m: string) => `${base}?tab=deliverables&month=${m}`;
          return (
            <section className="space-y-5">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="icon" asChild>
                  <Link
                    href={monthHref(prevMonth(month))}
                    aria-label="Previous month"
                    scroll={false}
                  >
                    <ChevronLeft />
                  </Link>
                </Button>
                <h2 className="min-w-32 text-center text-lg font-semibold">{label}</h2>
                <Button variant="ghost" size="icon" asChild>
                  <Link href={monthHref(nextMonth(month))} aria-label="Next month" scroll={false}>
                    <ChevronRight />
                  </Link>
                </Button>
                {tracker && (
                  <span className="text-fg-muted ml-2 text-sm">
                    <b className="text-fg tabular font-mono">{tracker.pct}%</b> delivered ·{" "}
                    <TrackBadge status={tracker.status} />
                  </span>
                )}
              </div>
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Deliverable plan</CardTitle>
                    <CardDescription>
                      What we promised for {label}. Copy it forward each month and adjust.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <PlanEditor
                    key={`${month}:${JSON.stringify(planData.plan?.lines.map((l) => [l.id, l.quantity, l.typeCode, l.platform, l.rhythm]) ?? [])}`}
                    clientId={client.id}
                    clientCode={client.code}
                    month={month}
                    monthLabel={label}
                    isDefault={!!planData.plan?.isDefault}
                    hasDefault={!!planData.defaultPlan}
                    hasPrev={planData.months.includes(prevMonth(month))}
                    types={opts.types.map((t) => ({ code: t.code, name: t.name }))}
                    rhythmDefaults={rhythm}
                    canEdit={can(user, "plan.manage")}
                    canCreate={can(user, "task.create")}
                    initial={(planData.plan?.lines ?? []).map((l) => ({
                      id: l.id,
                      platform: l.platform ?? "",
                      typeCode: l.typeCode,
                      quantity: l.quantity,
                      weekdays: (l.rhythm as { weekdays?: number[] } | null)?.weekdays ?? [],
                    }))}
                  />
                </CardContent>
              </Card>
              {tracker ? (
                <div className="space-y-2">
                  <h3 className="text-fg-muted text-xs font-semibold tracking-wide uppercase">
                    Tracker
                  </h3>
                  <TrackerTable tracker={tracker} />
                </div>
              ) : null}
            </section>
          );
        })()}

      {tab === "health" && !health && (
        <EmptyState icon={Gauge} title="Health is visible to PMs and Admin" />
      )}
      {tab === "health" && health && (
        <section className="grid gap-5 lg:grid-cols-[1fr_20rem]" data-testid="client-health">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Health · {formatDate(`${health.month}-01`).slice(3)}</CardTitle>
                <CardDescription>
                  Weighted score from the work itself plus the PM&apos;s rating. Factors with no
                  data this month are left out.
                </CardDescription>
              </div>
              <RecalcButton clientId={client.id} month={health.month} />
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap items-center gap-6">
                <HealthGauge score={health.score} band={health.band} />
                <div className="space-y-1">
                  <p className="text-fg-muted text-xs">Last {health.history.length} months</p>
                  <Sparkline
                    points={health.history.slice(-12)}
                    width={260}
                    height={56}
                    thresholds={health.thresholds}
                    showLabels
                  />
                </div>
              </div>
              <table className="w-full text-sm" data-testid="health-breakdown">
                <thead>
                  <tr className="text-fg-subtle text-left text-[11px] uppercase">
                    <th className="py-1 font-medium">Factor</th>
                    <th className="py-1 font-medium">This month</th>
                    <th className="w-36 py-1 font-medium">Score</th>
                    <th className="py-1 text-right font-medium">Weight</th>
                  </tr>
                </thead>
                <tbody>
                  {(health.breakdown.factors ?? []).map((f) => (
                    <tr key={f.key} className="border-border border-t">
                      <td className="py-2">{f.label}</td>
                      <td className="text-fg-muted py-2 text-xs">{f.value}</td>
                      <td className="py-2">
                        {f.score === null ? (
                          <span className="text-fg-subtle text-xs">no data</span>
                        ) : (
                          <span className="flex items-center gap-2">
                            <span className="bg-surface-strong h-1.5 w-20 overflow-hidden rounded-full">
                              <span
                                className={
                                  f.score >= 0.8
                                    ? "bg-success block h-full"
                                    : f.score >= 0.6
                                      ? "bg-warning block h-full"
                                      : "bg-danger block h-full"
                                }
                                style={{ width: `${Math.round(f.score * 100)}%` }}
                              />
                            </span>
                            <span className="tabular font-mono text-xs">
                              {Math.round(f.score * 100)}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="text-fg-subtle tabular py-2 text-right font-mono text-xs">
                        {f.weight}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>PM rating & flags</CardTitle>
            </CardHeader>
            <CardContent>
              <HealthManual
                clientId={client.id}
                month={health.month}
                rating={health.manualRating}
                flags={health.flags}
                canRate={can(user, "health.rate")}
              />
            </CardContent>
          </Card>
        </section>
      )}

      {tab === "reports" && !reports && (
        <EmptyState icon={BarChart3} title="Reports are visible to PMs and Admin" />
      )}
      {tab === "reports" && reports && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2].map((back) => {
              const m = (() => {
                let x = monthKey(todayKey());
                for (let i = 0; i < back; i++) x = prevMonth(x);
                return x;
              })();
              return (
                <Button key={m} size="sm" variant={back === 1 ? "primary" : "secondary"} asChild>
                  <Link href={`/reports/${client.code}/${m}`}>
                    <BarChart3 /> {formatDate(`${m}-01`).slice(3)} report
                  </Link>
                </Button>
              );
            })}
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Saved reports</CardTitle>
            </CardHeader>
            <CardContent>
              {reports.length === 0 ? (
                <p className="text-fg-subtle text-sm">No saved reports yet.</p>
              ) : (
                <ul className="divide-border divide-y">
                  {reports.map((r) => (
                    <li key={r.id}>
                      <Link
                        href={`/reports/${client.code}/${r.month}?v=${r.id}`}
                        className="hover:bg-surface-hover flex items-center justify-between gap-3 px-2 py-2 text-sm"
                      >
                        <span>{formatDate(`${r.month}-01`).slice(3)}</span>
                        <span className="text-fg-subtle text-xs">
                          saved {formatDateTime(r.createdAt)}
                          {r.createdBy ? ` by ${r.createdBy.name}` : ""}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </section>
      )}

      {tab === "tasks" && tasks && (
        <section className="space-y-3">
          <LinkTabs
            size="sm"
            active={scope}
            items={TASK_SCOPES.map((s) => ({
              id: s.id,
              label: s.label,
              href: `${base}?tab=tasks&scope=${s.id}`,
            }))}
          />
          <SelectionProvider enabled={can(user, "task.spillover")}>
            <TaskTable
              tasks={tasks.tasks}
              hrefFor={hrefFor}
              today={tasks.today}
              showClient={false}
            />
          </SelectionProvider>
        </section>
      )}

      {tab === "notes" && notes && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Client conversation log</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {can(user, "client.notes.write") && <NoteForm clientId={client.id} />}
              {notes.notes.length === 0 && <p className="text-fg-subtle text-sm">No notes yet.</p>}
              {notes.notes.map((n) => (
                <div key={n.id} className="flex gap-3">
                  <Avatar user={n.author} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs">
                      <span className="font-medium" style={{ color: n.author.colour }}>
                        {n.author.name}
                      </span>{" "}
                      <Badge>{NOTE_CHANNEL_LABEL[n.channel]}</Badge>{" "}
                      <span className="text-fg-subtle font-mono">
                        {formatDateTime(n.createdAt)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-sm whitespace-pre-wrap">{n.body}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2 text-sm">
                {notes.activity.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3">
                    <span className="text-fg-muted">
                      {a.action.replace(/^client\./, "").replace(/_/g, " ")}
                    </span>
                    <span className="text-fg-subtle font-mono text-xs">
                      {formatDateTime(a.createdAt)}
                    </span>
                  </li>
                ))}
                {!notes.activity.length && <p className="text-fg-subtle">No activity yet.</p>}
              </ol>
            </CardContent>
          </Card>
        </div>
      )}

      <TaskPanelSlot
        user={user}
        code={typeof sp.task === "string" ? sp.task : undefined}
        closeHref={closeHref}
      />
    </div>
  );
}

function QuickLink({
  href,
  icon: Icon,
  label,
  strong,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  strong?: boolean;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={
        strong
          ? "bg-accent/10 border-accent/30 text-fg hover:bg-accent/20 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
          : "border-border text-fg-muted hover:text-fg hover:bg-surface-hover inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs"
      }
    >
      <Icon className="size-3.5" /> {label}
    </a>
  );
}
