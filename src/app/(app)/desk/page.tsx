import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  CornerDownRight,
  Eye,
  MessageCircleOff,
  Send,
  ShieldAlert,
  UserX,
  Users,
  XCircle,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientLogo } from "@/components/ui/client-logo";
import { LinkTabs } from "@/components/ui/link-tabs";
import { TaskLink } from "@/components/tasks/task-views";
import { SelectBox, SelectionProvider } from "@/components/tasks/spill-dialog";
import { can } from "@/server/auth/permissions";
import { panelHrefs, TaskPanelSlot } from "@/components/tasks/task-panel-slot";
import { requireUser } from "@/server/auth/session";
import { deskTabs, getCommsDesk, getExecutionDesk, type DeskTask } from "@/server/domain/task/desk";
import type { ListTask } from "@/server/domain/task/queries";
import { cn } from "@/lib/utils";

export const metadata = { title: "PM Desk" };

function Panel({
  icon: Icon,
  title,
  description,
  count,
  tone,
  children,
  testId,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  count?: number;
  tone?: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <Card className="min-w-0" data-testid={testId}>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <Icon className={cn("size-4", tone)} /> {title}
            {count !== undefined && (
              <span className="text-fg-subtle tabular font-mono text-xs">{count}</span>
            )}
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent className="space-y-1.5">{children}</CardContent>
    </Card>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-fg-subtle py-2 text-sm">{children}</p>;
}

function Row({
  t,
  hrefFor,
  today,
  aside,
  selectable,
}: {
  t: DeskTask;
  hrefFor: (c: string) => string;
  today: string;
  aside?: React.ReactNode;
  selectable?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      {selectable && <SelectBox id={t.id} code={t.code} />}
      {aside && <span className="w-16 shrink-0 text-right">{aside}</span>}
      <TaskLink
        task={t as unknown as ListTask}
        href={hrefFor(t.code)}
        today={today}
        className="min-w-0 flex-1"
      />
    </div>
  );
}

const days = (n: number, warnAt = 2) => (
  <span
    className={cn(
      "tabular font-mono text-[11px]",
      n >= warnAt ? "text-danger" : n >= 1 ? "text-warning" : "text-fg-subtle",
    )}
  >
    {n === 0 ? "today" : `${n}d`}
  </span>
);

export default async function DeskPage({ searchParams }: PageProps<"/desk">) {
  const user = await requireUser();
  const sp = await searchParams;
  const tabs = deskTabs(user);
  if (!tabs.execution && !tabs.comms) redirect("/");
  const role =
    sp.role === "comms" && tabs.comms
      ? "comms"
      : sp.role === "execution" && tabs.execution
        ? "execution"
        : tabs.execution
          ? "execution"
          : "comms";
  const want = sp.scope === "all" ? "all" : sp.scope === "mine" ? "mine" : undefined;
  const { hrefFor, closeHref } = panelHrefs("/desk", sp);
  const exec = role === "execution" ? await getExecutionDesk(user, want) : null;
  const comms = role === "comms" ? await getCommsDesk(user, want) : null;
  const scope = (exec ?? comms)!.scope;
  const today = (exec ?? comms)!.today;
  const base = `/desk?role=${role}`;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">PM Desk</h1>
          <p className="text-fg-muted text-sm">
            {role === "execution"
              ? "Internal review, team flow and the mistakes that keep coming back."
              : "Client hand-off: what to send, who's waiting, what goes live."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tabs.execution && tabs.comms && (
            <LinkTabs
              size="sm"
              active={role}
              items={[
                { id: "execution", label: "Execution", href: "/desk?role=execution" },
                { id: "comms", label: "Client Comms", href: "/desk?role=comms" },
              ]}
            />
          )}
          {scope.hasClients && (
            <LinkTabs
              size="sm"
              active={scope.mine ? "mine" : "all"}
              items={[
                { id: "mine", label: "My clients", href: `${base}&scope=mine` },
                { id: "all", label: "All clients", href: `${base}&scope=all` },
              ]}
            />
          )}
        </div>
      </header>

      {exec && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel
            icon={Eye}
            tone="text-status-review"
            title="Internal review queue"
            description="Oldest first. Days since it was submitted."
            count={exec.reviewQueue.length}
            testId="review-queue"
          >
            {exec.reviewQueue.length === 0 && <Empty>Nothing waiting for review.</Empty>}
            {exec.reviewQueue.map((t) => (
              <Row key={t.id} t={t} hrefFor={hrefFor} today={today} aside={days(t.waitingDays)} />
            ))}
          </Panel>
          <Panel
            icon={XCircle}
            tone="text-danger"
            title="Most-failed checklist items"
            description="This month, from internal revisions."
            testId="most-failed"
          >
            {exec.mostFailed.length === 0 && <Empty>No failed items recorded this month.</Empty>}
            {exec.mostFailed.map((f) => {
              const max = exec.mostFailed[0]!.count;
              return (
                <div key={f.text} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-1.5">
                      {f.kind === "CLIENT" && <ShieldAlert className="text-warning size-3.5" />}{" "}
                      {f.text}
                    </span>
                    <span className="tabular text-danger font-mono text-xs">{f.count}</span>
                  </div>
                  <div className="bg-surface-strong h-1.5 overflow-hidden rounded-full">
                    <div
                      className="bg-danger/70 h-full rounded-full"
                      style={{ width: `${(f.count / max) * 100}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </Panel>
          <Panel
            icon={Users}
            title="Workload by person"
            description="Open tasks, due today, overdue and in revision."
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="text-fg-subtle text-left text-[11px] uppercase">
                  <th className="py-1 font-medium">Person</th>
                  <th className="py-1 text-right font-medium">Open</th>
                  <th className="py-1 text-right font-medium">Today</th>
                  <th className="py-1 text-right font-medium">Overdue</th>
                  <th className="py-1 text-right font-medium">Revision</th>
                </tr>
              </thead>
              <tbody>
                {exec.workload.map((w) => (
                  <tr key={w.user.id} className="border-border border-t">
                    <td className="py-1.5">
                      <Link
                        href={`/tasks?assignee=${w.user.id}&tab=all&status=OPEN&view=list`}
                        className="flex items-center gap-2"
                        style={{ color: w.user.colour }}
                      >
                        <Avatar user={w.user} size="xs" /> {w.user.name}
                      </Link>
                    </td>
                    <td className="tabular py-1.5 text-right font-mono">{w.open}</td>
                    <td
                      className={cn(
                        "tabular py-1.5 text-right font-mono",
                        w.today > w.user.dailyTaskLimit && "text-warning",
                      )}
                    >
                      {w.today}
                    </td>
                    <td
                      className={cn(
                        "tabular py-1.5 text-right font-mono",
                        w.overdue && "text-danger",
                      )}
                    >
                      {w.overdue}
                    </td>
                    <td
                      className={cn(
                        "tabular py-1.5 text-right font-mono",
                        w.revisions && "text-status-revision",
                      )}
                    >
                      {w.revisions}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel icon={UserX} tone="text-warning" title="Unassigned" count={exec.unassigned.length}>
            {exec.unassigned.length === 0 && <Empty>Everything has an owner.</Empty>}
            {exec.unassigned.map((t) => (
              <Row key={t.id} t={t} hrefFor={hrefFor} today={today} />
            ))}
          </Panel>
          <SelectionProvider enabled={can(user, "task.spillover")}>
            <Panel
              icon={CornerDownRight}
              tone="text-warning"
              title="Spillover queue"
              testId="spillover-queue"
              description="Still open from an earlier month. Tick tasks to move them with a reason."
              count={exec.spilloverQueue.length}
            >
              {exec.spilloverQueue.length === 0 && <Empty>Nothing carried over.</Empty>}
              {exec.spilloverQueue.map((t) => (
                <Row key={t.id} t={t} hrefFor={hrefFor} today={today} selectable />
              ))}
            </Panel>
          </SelectionProvider>
        </div>
      )}

      {comms && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel
            icon={Send}
            tone="text-accent"
            title="Send to client"
            description="Approved internally, not yet sent."
            count={comms.sendQueue.length}
            testId="send-queue"
          >
            {comms.sendQueue.length === 0 && <Empty>Nothing to send.</Empty>}
            {comms.sendQueue.map((t) => (
              <Row key={t.id} t={t} hrefFor={hrefFor} today={today} />
            ))}
          </Panel>
          <Panel
            icon={Clock}
            tone="text-status-review"
            title="Waiting on client"
            description="Days since it was sent."
            count={comms.waiting.length}
            testId="waiting-on-client"
          >
            {comms.waiting.length === 0 && <Empty>No pending client approvals.</Empty>}
            {comms.waiting.map((t) => (
              <Row
                key={t.id}
                t={t}
                hrefFor={hrefFor}
                today={today}
                aside={days(t.waitingDays, 3)}
              />
            ))}
          </Panel>
          <Panel
            icon={CalendarClock}
            tone="text-status-approved"
            title="Ready to schedule"
            count={comms.readyToSchedule.length}
          >
            {comms.readyToSchedule.length === 0 && <Empty>Nothing approved and waiting.</Empty>}
            {comms.readyToSchedule.map((t) => (
              <Row key={t.id} t={t} hrefFor={hrefFor} today={today} />
            ))}
          </Panel>
          <Panel
            icon={CalendarClock}
            tone="text-status-published"
            title="Today's publishes"
            count={comms.todaysPublishes.length}
          >
            {comms.todaysPublishes.length === 0 && <Empty>Nothing due to go live today.</Empty>}
            {comms.todaysPublishes.map((t) => (
              <Row key={t.id} t={t} hrefFor={hrefFor} today={today} />
            ))}
          </Panel>
          <Panel
            icon={MessageCircleOff}
            tone="text-warning"
            title="No client update in 7+ days"
            description="No note logged and nothing sent or approved."
            count={comms.quietClients.length}
          >
            {comms.quietClients.length === 0 && (
              <Empty>Every client heard from us this week.</Empty>
            )}
            {comms.quietClients.map((c) => (
              <Link
                key={c.id}
                href={`/clients/${c.code}?tab=notes`}
                className="hover:bg-surface-hover flex items-center gap-3 rounded-lg px-2 py-1.5"
              >
                <ClientLogo client={c} size="sm" />
                <span className="flex-1 text-sm">{c.name}</span>
                <span className="text-warning tabular font-mono text-xs">
                  {c.days === null ? "never" : `${c.days}d`}
                </span>
              </Link>
            ))}
          </Panel>
          <Panel
            icon={AlertTriangle}
            tone="text-danger"
            title="Client-caused spillovers"
            description="Inputs missing or approval delayed."
            count={comms.clientCausedSpills.length}
          >
            {comms.clientCausedSpills.length === 0 && <Empty>None this month.</Empty>}
            {comms.clientCausedSpills.map((t) => (
              <Row key={t.id} t={t} hrefFor={hrefFor} today={today} />
            ))}
          </Panel>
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
