import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { monthFromParams } from "@/components/calendar/calendar-view";
import { ROLE_LABELS } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { nextMonth, prevMonth } from "@/server/domain/deliverable/schedule";
import { getTeamStats } from "@/server/domain/team/stats";
import { formatDate } from "@/lib/date";
import { cn } from "@/lib/utils";

export const metadata = { title: "Team" };

const pctTone = (p: number | null, good = 85, ok = 70) =>
  p === null
    ? "text-fg-subtle"
    : p >= good
      ? "text-success"
      : p >= ok
        ? "text-warning"
        : "text-danger";

export default async function TeamPage({ searchParams }: PageProps<"/team">) {
  const user = await requirePermission("workload.view");
  const sp = await searchParams;
  const month = monthFromParams(sp);
  const { rows } = await getTeamStats(user, month);
  const label = formatDate(`${month}-01`).slice(3);
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Team</h1>
          <p className="text-fg-muted text-sm">
            Load right now, and how {label} went: on-time delivery, SOP first-pass rate (approved
            internally without a revision) and spillovers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" asChild>
            <Link href={`/team?month=${prevMonth(month)}`} aria-label="Previous month">
              <ChevronLeft />
            </Link>
          </Button>
          <span className="min-w-24 text-center font-semibold">{label}</span>
          <Button variant="ghost" size="icon" asChild>
            <Link href={`/team?month=${nextMonth(month)}`} aria-label="Next month">
              <ChevronRight />
            </Link>
          </Button>
        </div>
      </header>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm" data-testid="team-table">
          <thead>
            <tr className="text-fg-subtle border-border border-b text-left text-[11px] uppercase">
              <th className="px-4 py-2.5 font-medium">Person</th>
              <th className="px-2 py-2.5 text-right font-medium">Open</th>
              <th className="px-2 py-2.5 text-right font-medium">Overdue</th>
              <th className="px-2 py-2.5 text-right font-medium">Completed</th>
              <th className="px-2 py-2.5 text-right font-medium">On time</th>
              <th
                className="px-2 py-2.5 text-right font-medium"
                title="Approved internally without an internal revision"
              >
                First pass
              </th>
              <th className="px-2 py-2.5 text-right font-medium">Failed items</th>
              <th className="px-4 py-2.5 text-right font-medium">Spillovers</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.user.id}
                className={cn(
                  "border-border border-b last:border-0",
                  !r.user.isActive && "opacity-60",
                )}
                data-testid="team-row"
              >
                <td className="px-4 py-2.5">
                  <Link
                    href={`/tasks?assignee=${r.user.id}&tab=all&status=OPEN&view=list`}
                    className="flex items-center gap-3"
                  >
                    <Avatar user={r.user} size="md" />
                    <div>
                      <p className="font-medium" style={{ color: r.user.colour }}>
                        {r.user.name} {!r.user.isActive && <Badge>Inactive</Badge>}
                      </p>
                      <p className="text-fg-subtle text-[11px]">
                        {r.user.title ?? r.user.roles.map((x) => ROLE_LABELS[x]).join(", ")}
                      </p>
                    </div>
                  </Link>
                </td>
                <td className="tabular px-2 py-2.5 text-right font-mono">{r.open}</td>
                <td
                  className={cn(
                    "tabular px-2 py-2.5 text-right font-mono",
                    r.overdue ? "text-danger" : "text-fg-subtle",
                  )}
                >
                  {r.overdue}
                </td>
                <td className="tabular px-2 py-2.5 text-right font-mono">{r.completed}</td>
                <td
                  className={cn("tabular px-2 py-2.5 text-right font-mono", pctTone(r.onTimePct))}
                >
                  {r.onTimePct === null ? "—" : `${r.onTimePct}%`}
                </td>
                <td
                  className={cn(
                    "tabular px-2 py-2.5 text-right font-mono",
                    pctTone(r.firstPassPct, 80, 60),
                  )}
                  title={`${r.approvedCount} approved internally`}
                >
                  {r.firstPassPct === null ? "—" : `${r.firstPassPct}%`}
                </td>
                <td
                  className={cn(
                    "tabular px-2 py-2.5 text-right font-mono",
                    r.failedItems ? "text-danger" : "text-fg-subtle",
                  )}
                >
                  {r.failedItems}
                </td>
                <td className="tabular px-4 py-2.5 text-right font-mono text-xs">
                  {r.spillsAgency + r.spillsClient === 0 ? (
                    <span className="text-fg-subtle">0</span>
                  ) : (
                    <span title="agency-caused · client-caused">
                      <span className="text-warning">{r.spillsAgency}</span> ·{" "}
                      <span className="text-fg-muted">{r.spillsClient} client</span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
