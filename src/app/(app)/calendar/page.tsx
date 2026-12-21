import type { Platform, TaskStatus } from "@/generated/prisma/enums";
import { ClearFilters, UrlSelect } from "@/components/filters/url-controls";
import { CalendarView, monthFromParams } from "@/components/calendar/calendar-view";
import { panelHrefs, TaskPanelSlot } from "@/components/tasks/task-panel-slot";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { listPmCandidates } from "@/server/domain/client/queries";
import { getTaskFormOptions } from "@/server/domain/task/queries";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { STATUS_META, TASK_STATUSES } from "@/server/domain/task/status";

export const metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const user = await requirePermission("task.view");
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const [opts, pms] = await Promise.all([getTaskFormOptions(), listPmCandidates()]);
  const month = monthFromParams(sp);
  const { closeHref } = panelHrefs("/calendar", sp);
  const viewAll = can(user, "task.viewAll");
  const pmOptions = [...new Map([...pms.execution, ...pms.comms].map((u) => [u.id, u])).values()];
  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Brand calendar</h1>
        <p className="text-fg-muted text-sm">Every brand&apos;s deliverables in one place.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <UrlSelect
          name="client"
          label="All clients"
          options={opts.clients.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }))}
        />
        {viewAll && (
          <UrlSelect
            name="pm"
            label="Any PM"
            options={pmOptions.map((u) => ({ value: u.id, label: u.name }))}
          />
        )}
        {viewAll && (
          <UrlSelect
            name="assignee"
            label="Everyone"
            options={opts.users.map((u) => ({ value: u.id, label: u.name }))}
          />
        )}
        <UrlSelect
          name="platform"
          label="Any platform"
          options={Object.entries(PLATFORM_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <UrlSelect
          name="status"
          label="Any status"
          options={TASK_STATUSES.map((s) => ({ value: s, label: STATUS_META[s].label }))}
        />
        <ClearFilters keep={["month"]} />
      </div>
      <CalendarView
        user={user}
        basePath="/calendar"
        sp={sp}
        filters={{
          month,
          client: get("client"),
          pm: get("pm"),
          assignee: get("assignee"),
          platform:
            get("platform") && get("platform")! in PLATFORM_LABELS
              ? (get("platform") as Platform)
              : undefined,
          status:
            get("status") && (TASK_STATUSES as readonly string[]).includes(get("status")!)
              ? (get("status") as TaskStatus)
              : undefined,
        }}
      />
      <TaskPanelSlot user={user} code={get("task")} closeHref={closeHref} />
    </div>
  );
}
