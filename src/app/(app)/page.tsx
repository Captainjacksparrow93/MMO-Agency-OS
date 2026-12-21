import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  CheckCheck,
  CircleCheck,
  CirclePause,
  CircleDashed,
  CornerDownRight,
  Eye,
  Gauge,
  Layers,
  Radio,
  RotateCcw,
  Target,
  Users,
  Zap,
} from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkTabs } from "@/components/ui/link-tabs";
import { PulseDot } from "@/components/ui/pulse-dot";
import { TaskLink } from "@/components/tasks/task-views";
import { panelHrefs, TaskPanelSlot } from "@/components/tasks/task-panel-slot";
import { can } from "@/server/auth/permissions";
import { requireUser } from "@/server/auth/session";
import { PERIODS, type PeriodId } from "@/server/domain/task/filters";
import { getCommandCenter, getStatusCounts } from "@/server/domain/task/queries";
import { formatDate, monthKey, todayKey } from "@/lib/date";
import { getTrackers } from "@/server/domain/deliverable/service";
import { TrackBadge } from "@/components/deliverables/tracker";
import { HealthBadge } from "@/components/health/health-ui";
import { clientsNeedingAttention } from "@/server/domain/health/service";
import { cn } from "@/lib/utils";

export const metadata = { title: "Command Center" };

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const sp = await searchParams;
  const period: PeriodId = PERIODS.some((p) => p.id === sp.period)
    ? (sp.period as PeriodId)
    : "month";
  const [counts, cc, trackers] = await Promise.all([
    getStatusCounts(user, period),
    getCommandCenter(user),
    can(user, "workload.view")
      ? getTrackers(user, { month: monthKey(todayKey()) })
      : Promise.resolve([]),
  ]);
  const attention = can(user, "health.view") ? await clientsNeedingAttention(user) : [];
  const atRisk = trackers
    .filter((t) => t.status === "behind" || t.status === "at_risk")
    .slice(0, 6);
  const { hrefFor, closeHref } = panelHrefs("/", sp);
  const first = user.name.split(" ")[0];
  const viewAll = can(user, "task.viewAll");

  // Card → filtered task list. Period maps onto the Tasks tab of the same range.
  const tab = period === "all" ? "all" : period;
  const q = (extra: string) => `/tasks?tab=${tab}&view=list${extra}`;

  const cards = [
    { label: "All tasks", value: counts.ALL, icon: Layers, tone: "text-accent", href: q("") },
    {
      label: "Pending",
      value: counts.TODO + counts.IN_PROGRESS,
      icon: CircleDashed,
      tone: "text-status-progress",
      href: q("&status=OPEN"),
      hint: "To do + in progress",
    },
    {
      label: "Overdue",
      value: counts.OVERDUE,
      icon: AlertTriangle,
      tone: "text-danger",
      href: q("&overdue=1"),
    },
    {
      label: "In review · internal",
      value: counts.REVIEW_INTERNAL,
      icon: Eye,
      tone: "text-status-review",
      href: q("&status=IN_REVIEW"),
    },
    {
      label: "In review · client",
      value: counts.REVIEW_CLIENT,
      icon: Eye,
      tone: "text-status-review",
      href: q("&status=IN_REVIEW"),
    },
    {
      label: "Revisions",
      value: counts.REVISION,
      icon: RotateCcw,
      tone: "text-status-revision",
      href: q("&status=REVISION"),
    },
    {
      label: "On hold",
      value: counts.ON_HOLD,
      icon: CirclePause,
      tone: "text-status-hold",
      href: q("&status=ON_HOLD"),
    },
    {
      label: "Approved",
      value: counts.APPROVED,
      icon: CircleCheck,
      tone: "text-status-approved",
      hint: "Ready to schedule",
      href: q("&status=APPROVED"),
    },
    {
      label: "Scheduled",
      value: counts.SCHEDULED,
      icon: CalendarClock,
      tone: "text-status-scheduled",
      href: q("&status=SCHEDULED"),
    },
    {
      label: "Published",
      value: counts.PUBLISHED,
      icon: Radio,
      tone: "text-status-published",
      href: q("&status=PUBLISHED"),
    },
    {
      label: "Completed",
      value: counts.COMPLETED,
      icon: CheckCheck,
      tone: "text-status-completed",
      href: q("&status=COMPLETED"),
    },
    {
      label: "Spilled this month",
      value: counts.SPILLED_MONTH,
      icon: CornerDownRight,
      tone: "text-warning",
      href: "/tasks?tab=all&view=list&spilled=1",
    },
    {
      label: "Open ad-hoc",
      value: counts.ADHOC_OPEN,
      icon: Zap,
      tone: "text-status-review",
      href: "/tasks?tab=adhoc&view=list&status=OPEN",
    },
  ];

  const todayTasks = cc.workload.flatMap((w) => w.tasks);

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-fg-subtle font-mono text-xs">{formatDate(cc.today)} · IST</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Good to see you, <span className="text-accent-gradient">{first}</span>
          </h1>
          <p className="text-fg-muted mt-1 text-sm">
            {viewAll ? "Everything across the agency, at a glance." : "Your work, at a glance."}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <PulseDot className="text-success" label="All systems live" />
          <LinkTabs
            size="sm"
            active={period}
            items={PERIODS.map((p) => ({
              id: p.id,
              label: p.label,
              href: p.id === "month" ? "/" : `/?period=${p.id}`,
            }))}
          />
        </div>
      </section>

      <section
        aria-label="Task status counts"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
      >
        {cards.map((c) => (
          <StatCard
            key={c.label}
            label={c.label}
            value={c.value}
            icon={c.icon}
            toneClass={c.tone}
            hint={c.hint}
            href={c.href}
          />
        ))}
      </section>

      {/* Workload strip */}
      {cc.workload.length > 0 && (
        <section aria-label="Team workload" className="space-y-3">
          <h2 className="text-fg-muted flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
            <Users className="size-3.5" /> Team workload today
          </h2>
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {cc.workload.map((w) => (
              <Link
                key={w.user.id}
                href={`/tasks?assignee=${w.user.id}`}
                className="glass hover:border-border-strong flex min-w-44 shrink-0 items-center gap-3 rounded-xl p-3 transition-colors"
                data-testid="workload-chip"
              >
                <Avatar user={w.user} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium" style={{ color: w.user.colour }}>
                    {w.user.name.split(" ")[0]}
                  </p>
                  <p className="text-fg-subtle tabular font-mono text-[11px]">
                    <span className={cn(w.today > w.limit && "text-warning")}>
                      {w.today}/{w.limit} today
                    </span>
                    {w.overdue > 0 && <span className="text-danger"> · {w.overdue} late</span>}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="min-w-0 lg:col-span-3">
          <CardHeader>
            <div>
              <CardTitle>Today across the team</CardTitle>
              <CardDescription>
                Due today plus anything still overdue, grouped by person.
              </CardDescription>
            </div>
            <Link href="/tasks" className="text-accent text-xs hover:underline">
              Open Tasks →
            </Link>
          </CardHeader>
          <CardContent className="space-y-5">
            {todayTasks.length === 0 ? (
              <EmptyState icon={CheckCheck} title="Nothing due today">
                Enjoy the calm.
              </EmptyState>
            ) : (
              cc.workload
                .filter((w) => w.tasks.length)
                .map((w) => (
                  <div key={w.user.id} className="space-y-1.5">
                    <p
                      className="flex items-center gap-2 text-xs font-medium"
                      style={{ color: w.user.colour }}
                    >
                      <Avatar user={w.user} size="xs" /> {w.user.name}
                      <span className="text-fg-subtle tabular font-mono">{w.tasks.length}</span>
                    </p>
                    {w.tasks.slice(0, 6).map((t) => (
                      <TaskLink key={t.id} task={t} href={hrefFor(t.code)} today={cc.today} />
                    ))}
                    {w.tasks.length > 6 && (
                      <Link
                        href={`/tasks?assignee=${w.user.id}`}
                        className="text-fg-subtle hover:text-fg block pl-1 text-xs"
                      >
                        +{w.tasks.length - 6} more
                      </Link>
                    )}
                  </div>
                ))
            )}
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Upcoming publishes</CardTitle>
                <CardDescription>Next 7 days, not yet live.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {cc.upcoming.length === 0 && (
                <p className="text-fg-subtle text-sm">Nothing scheduled to go out.</p>
              )}
              {cc.upcoming.map((t) => (
                <div key={t.id} className="flex items-center gap-2">
                  <span className="text-fg-subtle tabular w-14 shrink-0 font-mono text-[11px]">
                    {formatDate(t.publishDate!).slice(0, 6)}
                  </span>
                  <TaskLink
                    task={t}
                    href={hrefFor(t.code)}
                    today={cc.today}
                    className="min-w-0 flex-1"
                  />
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Target className="size-4" /> Deliverables at risk
              </CardTitle>
            </CardHeader>
            <CardContent>
              {atRisk.length === 0 ? (
                <p className="text-fg-subtle text-sm">Every client is on track this month.</p>
              ) : (
                <ul className="space-y-2" data-testid="deliverables-at-risk">
                  {atRisk.map((t) => (
                    <li key={t.client.id}>
                      <Link
                        href={`/clients/${t.client.code}?tab=deliverables`}
                        className="hover:bg-surface-hover flex items-center gap-3 rounded-lg px-2 py-1.5"
                      >
                        <span className="text-accent w-9 font-mono text-xs">{t.client.code}</span>
                        <span className="flex-1 truncate text-sm">{t.client.name}</span>
                        <span className="text-fg-muted tabular font-mono text-xs">{t.pct}%</span>
                        <TrackBadge status={t.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Gauge className="size-4" /> Clients needing attention
              </CardTitle>
            </CardHeader>
            <CardContent>
              {attention.length === 0 ? (
                <p className="text-fg-subtle text-sm">No client is amber, red or flagged.</p>
              ) : (
                <ul className="space-y-1" data-testid="clients-attention">
                  {attention.map((c) => (
                    <li key={c.id}>
                      <Link
                        href={`/clients/${c.code}?tab=health`}
                        className="hover:bg-surface-hover flex items-center gap-3 rounded-lg px-2 py-1.5"
                      >
                        <span className="text-accent w-9 font-mono text-xs">{c.code}</span>
                        <span className="flex-1 truncate text-sm">{c.name}</span>
                        {c.flags.length > 0 && (
                          <span className="text-danger text-[11px]">
                            {c.flags.length} flag{c.flags.length === 1 ? "" : "s"}
                          </span>
                        )}
                        <HealthBadge score={c.score} band={c.band} size="sm" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <TaskPanelSlot
        user={user}
        code={typeof sp.task === "string" ? sp.task : undefined}
        closeHref={closeHref}
      />
    </div>
  );
}
