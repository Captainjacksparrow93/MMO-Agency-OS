import Link from "next/link";
import { Plus, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LinkTabs } from "@/components/ui/link-tabs";
import {
  ClearFilters,
  UrlDateRange,
  UrlSearch,
  UrlSelect,
  UrlToggle,
} from "@/components/filters/url-controls";
import { SelectionProvider } from "@/components/tasks/spill-dialog";
import { PersonBoard, StatusBoard, TaskTable } from "@/components/tasks/task-views";
import { panelHrefs, TaskPanelSlot } from "@/components/tasks/task-panel-slot";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { filtersToQuery, parseTaskFilters, TABS, VIEWS } from "@/server/domain/task/filters";
import {
  getTaskFormOptions,
  groupByPerson,
  listTasks,
  LIST_LIMIT,
} from "@/server/domain/task/queries";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { STATUS_META, TASK_STATUSES } from "@/server/domain/task/status";
import { formatDate } from "@/lib/date";
import { PRIORITY_LABEL } from "@/lib/labels";

export const metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requirePermission("task.view");
  const sp = await searchParams;
  const f = parseTaskFilters(sp);
  const [{ tasks, truncated, today, range }, opts] = await Promise.all([
    listTasks(user, f),
    getTaskFormOptions(),
  ]);
  const { hrefFor, closeHref } = panelHrefs("/tasks", sp);
  const cards = f.view === "person" ? await groupByPerson(user, tasks, today) : [];
  const viewAll = can(user, "task.viewAll");

  const rangeLabel =
    f.tab === "adhoc"
      ? "All ad-hoc requests, any date"
      : range
        ? range.from === range.to
          ? formatDate(range.from) + (f.tab === "today" ? " · plus anything still overdue" : "")
          : `${formatDate(range.from)} → ${formatDate(range.to)}`
        : "All dates";

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tasks</h1>
          <p className="text-fg-muted text-sm">
            <span className="tabular font-mono">{tasks.length}</span> task
            {tasks.length === 1 ? "" : "s"} · {rangeLabel}
          </p>
        </div>
        {can(user, "task.create") && (
          <div className="flex gap-2">
            <Button variant="secondary" asChild>
              <Link href="/tasks/new/adhoc">
                <Zap /> Ad-hoc task
              </Link>
            </Button>
            <Button asChild>
              <Link href="/tasks/new">
                <Plus /> New tasks
              </Link>
            </Button>
          </div>
        )}
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <LinkTabs
          active={f.tab}
          items={TABS.map((t) => ({
            id: t.id,
            label:
              t.id === "adhoc" ? (
                <>
                  <Zap className="size-3.5" /> {t.label}
                </>
              ) : (
                t.label
              ),
            href: `/tasks${filtersToQuery({ ...f, tab: t.id, from: t.id === "custom" ? f.from : undefined, to: t.id === "custom" ? f.to : undefined })}`,
          }))}
        />
        <LinkTabs
          size="sm"
          active={f.view}
          items={VIEWS.map((v) => ({
            id: v.id,
            label: v.label,
            href: `/tasks${filtersToQuery({ ...f, view: v.id })}`,
          }))}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2" aria-label="Filters">
        <UrlSearch placeholder="Search title or task code" />
        {f.tab === "custom" && <UrlDateRange />}
        <UrlSelect
          name="client"
          label="All clients"
          options={opts.clients.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }))}
        />
        {viewAll && (
          <UrlSelect
            name="assignee"
            label="Everyone"
            options={[
              { value: "none", label: "Unassigned" },
              ...opts.users.map((u) => ({ value: u.id, label: u.name })),
            ]}
          />
        )}
        <UrlSelect
          name="status"
          label="Any status"
          options={[
            { value: "OPEN", label: "Open (not done)" },
            ...TASK_STATUSES.map((s) => ({ value: s, label: STATUS_META[s].label })),
          ]}
        />
        <UrlSelect
          name="kind"
          label="Regular + ad-hoc"
          options={[
            { value: "REGULAR", label: "Regular" },
            { value: "ADHOC", label: "Ad-hoc" },
          ]}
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
          name="priority"
          label="Any priority"
          options={Object.entries(PRIORITY_LABEL).map(([value, label]) => ({ value, label }))}
        />
        <UrlToggle name="overdue" label="Overdue" />
        <UrlToggle name="spilled" label="Spilled" />
        <ClearFilters />
      </div>

      {truncated && (
        <p className="border-warning/30 bg-warning/10 text-warning rounded-lg border px-3 py-2 text-xs">
          Showing the first {LIST_LIMIT} tasks. Narrow the filters to see the rest.
        </p>
      )}

      {f.view === "person" && <PersonBoard cards={cards} hrefFor={hrefFor} today={today} />}
      {f.view === "status" && <StatusBoard tasks={tasks} hrefFor={hrefFor} today={today} />}
      {f.view === "list" && (
        <SelectionProvider enabled={can(user, "task.spillover")}>
          <TaskTable tasks={tasks} hrefFor={hrefFor} today={today} />
        </SelectionProvider>
      )}

      <TaskPanelSlot
        user={user}
        code={typeof sp.task === "string" ? sp.task : undefined}
        closeHref={closeHref}
      />
    </div>
  );
}
