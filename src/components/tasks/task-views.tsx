import Link from "next/link";
import { AlertTriangle, Inbox, RotateCcw, UserX } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { TaskCode } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { StatusPill, STATUS_CLASSES } from "@/components/ui/status-pill";
import { TaskChip, type TaskChipData } from "@/components/ui/task-chip";
import type { ListTask, PersonCard } from "@/server/domain/task/queries";
import { STATUS_META, TASK_STATUSES } from "@/server/domain/task/status";
import { ROLE_LABELS } from "@/server/auth/permissions";
import { dueLabel, formatDate } from "@/lib/date";
import { PRIORITY_LABEL, SPILL_REASON_LABEL } from "@/lib/labels";
import { SelectBox } from "./spill-dialog";
import { cn } from "@/lib/utils";

export type HrefFor = (code: string) => string;

export function toChip(t: ListTask, today: string): TaskChipData {
  return {
    code: t.code,
    title: t.title,
    status: t.status,
    platform: t.platform,
    priority: t.priority,
    kind: t.kind,
    dueLabel: dueLabel(t.dueDate, today) + (t.dueTime ? ` ${t.dueTime}` : ""),
    overdue: t.overdue,
    spilled: t.spilloverCount > 0 || !!t.spilledFromMonth,
    spillTitle: spillTitle(t),
    assignee: t.assignee,
  };
}

export function spillTitle(
  t: Pick<ListTask, "spilloverReason" | "originalDueDate" | "spilloverCount" | "spilledFromMonth">,
) {
  if (!t.spilloverCount && !t.spilledFromMonth) return undefined;
  const parts = [
    t.spilloverCount ? `Spilled ×${t.spilloverCount}` : "Spilled over — needs a new date",
  ];
  if (t.spilloverReason) parts.push(SPILL_REASON_LABEL[t.spilloverReason]);
  if (t.originalDueDate) parts.push(`originally due ${formatDate(t.originalDueDate)}`);
  return parts.join(" · ");
}

export function TaskLink({
  task,
  href,
  today,
  className,
}: {
  task: ListTask;
  href: string;
  today: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      className={cn("block rounded-lg focus-visible:outline-2", className)}
      data-task-code={task.code}
    >
      <TaskChip task={toChip(task, today)} />
    </Link>
  );
}

/** Default Tasks view: one card per person (PLAN §7.2). */
export function PersonBoard({
  cards,
  hrefFor,
  today,
}: {
  cards: PersonCard[];
  hrefFor: HrefFor;
  today: string;
}) {
  if (!cards.length)
    return (
      <EmptyState icon={Inbox} title="Nothing here">
        No tasks match this tab and these filters.
      </EmptyState>
    );
  return (
    <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-3 max-md:flex-col max-md:overflow-visible sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      {cards.map((c) => (
        <Card
          key={c.user?.id ?? "unassigned"}
          className="flex w-full shrink-0 snap-start flex-col md:w-[22rem]"
          style={c.user ? { boxShadow: `inset 0 2px 0 0 ${c.user.colour}` } : undefined}
          data-testid="person-card"
        >
          <div className="flex items-center gap-3 p-4 pb-3">
            {c.user ? (
              <Avatar user={c.user} size="md" />
            ) : (
              <span className="border-border text-fg-subtle inline-flex size-9 items-center justify-center rounded-full border border-dashed">
                <UserX className="size-4" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p
                className="truncate font-medium"
                style={c.user ? { color: c.user.colour } : undefined}
              >
                {c.user?.name ?? "Unassigned"}
              </p>
              <p className="text-fg-subtle truncate text-[11px]">
                {c.user
                  ? (c.user.title ??
                    c.user.roles.map((r) => ROLE_LABELS[r as keyof typeof ROLE_LABELS]).join(" · "))
                  : "Needs an owner"}
              </p>
            </div>
            <div className="flex gap-1.5 text-center">
              <Count label="Today" v={c.counts.today} />
              <Count
                label="Late"
                v={c.counts.overdue}
                tone={c.counts.overdue ? "text-danger" : undefined}
                icon={c.counts.overdue ? AlertTriangle : undefined}
              />
              <Count
                label="Rev"
                v={c.counts.revision}
                tone={c.counts.revision ? "text-status-revision" : undefined}
                icon={c.counts.revision ? RotateCcw : undefined}
              />
            </div>
          </div>
          <div className="flex-1 space-y-1.5 px-3 pb-3">
            {c.tasks.length === 0 ? (
              <p className="text-fg-subtle px-1 py-4 text-center text-xs">Nothing due. </p>
            ) : (
              c.tasks.map((t) => (
                <TaskLink key={t.id} task={t} href={hrefFor(t.code)} today={today} />
              ))
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}

function Count({
  label,
  v,
  tone,
  icon: Icon,
}: {
  label: string;
  v: number;
  tone?: string;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="bg-surface-strong min-w-10 rounded-md px-1.5 py-1">
      <p
        className={cn(
          "tabular inline-flex items-center gap-0.5 font-mono text-sm leading-none",
          tone ?? "text-fg",
        )}
      >
        {Icon && <Icon className="size-3" />}
        {v}
      </p>
      <p className="text-fg-subtle mt-0.5 text-[9px] uppercase">{label}</p>
    </div>
  );
}

/** Kanban by status. Moves happen through the task's next-step bar (guards!), not drag. */
export function StatusBoard({
  tasks,
  hrefFor,
  today,
}: {
  tasks: ListTask[];
  hrefFor: HrefFor;
  today: string;
}) {
  return (
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      {TASK_STATUSES.map((s) => {
        const col = tasks.filter((t) => t.status === s);
        return (
          <section
            key={s}
            className="bg-surface/40 border-border flex w-72 shrink-0 flex-col rounded-xl border"
            aria-label={STATUS_META[s].label}
          >
            <header className="flex items-center justify-between px-3 py-2.5">
              <StatusPill status={s} size="sm" />
              <span className="text-fg-subtle tabular font-mono text-xs">{col.length}</span>
            </header>
            <div className={cn("h-0.5", STATUS_CLASSES[s].dot, "opacity-40")} />
            <div className="max-h-[70vh] space-y-1.5 overflow-y-auto p-2">
              {col.map((t) => (
                <TaskLink key={t.id} task={t} href={hrefFor(t.code)} today={today} />
              ))}
              {!col.length && <p className="text-fg-subtle py-6 text-center text-xs">—</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Dense table view. */
export function TaskTable({
  tasks,
  hrefFor,
  today,
  showClient = true,
}: {
  tasks: ListTask[];
  hrefFor: HrefFor;
  today: string;
  showClient?: boolean;
}) {
  if (!tasks.length)
    return (
      <EmptyState icon={Inbox} title="No tasks">
        Nothing matches these filters.
      </EmptyState>
    );
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="text-fg-subtle border-border border-b text-left text-[11px] tracking-wide uppercase">
            <th className="w-0 pl-3" aria-label="Select" />
            <th className="px-4 py-2.5 font-medium">Task</th>
            {showClient && <th className="px-3 py-2.5 font-medium">Client</th>}
            <th className="px-3 py-2.5 font-medium">Status</th>
            <th className="px-3 py-2.5 font-medium">Assignee</th>
            <th className="px-3 py-2.5 font-medium">Due</th>
            <th className="px-3 py-2.5 font-medium">Publish</th>
            <th className="px-3 py-2.5 font-medium">Priority</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((t) => (
            <tr
              key={t.id}
              className="border-border hover:bg-surface-hover/60 border-b last:border-0"
              data-task-code={t.code}
            >
              <td className="w-0 pl-3">
                <SelectBox id={t.id} code={t.code} />
              </td>
              <td className="max-w-[28rem] px-4 py-2">
                <Link href={hrefFor(t.code)} scroll={false} className="group block">
                  <span className="flex items-center gap-2">
                    <TaskCode code={t.code} />
                    {t.kind === "ADHOC" && (
                      <span className="text-status-review text-[10px] font-semibold">AD-HOC</span>
                    )}
                    {(t.spilloverCount > 0 || t.spilledFromMonth) && (
                      <span className="text-warning text-[10px]" title={spillTitle(t)}>
                        ↪ spilled
                      </span>
                    )}
                  </span>
                  <span className="group-hover:text-accent flex items-center gap-1.5 truncate">
                    {t.platform && (
                      <PlatformIcon
                        platform={t.platform}
                        className="text-fg-subtle size-3.5 shrink-0"
                      />
                    )}
                    <span className="truncate">{t.title}</span>
                  </span>
                </Link>
              </td>
              {showClient && (
                <td className="text-fg-muted px-3 py-2 font-mono text-xs">{t.client.code}</td>
              )}
              <td className="px-3 py-2">
                <StatusPill
                  status={t.status}
                  size="sm"
                  detail={
                    t.status === "IN_REVIEW"
                      ? t.reviewStage === "CLIENT"
                        ? "Client"
                        : "Internal"
                      : null
                  }
                />
              </td>
              <td className="px-3 py-2">
                {t.assignee ? (
                  <span
                    className="inline-flex items-center gap-1.5 text-xs"
                    style={{ color: t.assignee.colour }}
                  >
                    <Avatar user={t.assignee} size="xs" /> {t.assignee.name.split(" ")[0]}
                  </span>
                ) : (
                  <span className="text-fg-subtle text-xs">—</span>
                )}
              </td>
              <td
                className={cn(
                  "tabular px-3 py-2 font-mono text-xs",
                  t.overdue ? "text-danger" : "text-fg-muted",
                )}
              >
                {dueLabel(t.dueDate, today)}
              </td>
              <td className="text-fg-muted tabular px-3 py-2 font-mono text-xs">
                {t.publishDate ? formatDate(t.publishDate) : "—"}
              </td>
              <td
                className={cn(
                  "px-3 py-2 text-xs",
                  t.priority === "URGENT"
                    ? "text-danger font-semibold"
                    : t.priority === "HIGH"
                      ? "text-warning"
                      : "text-fg-muted",
                )}
              >
                {PRIORITY_LABEL[t.priority]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
