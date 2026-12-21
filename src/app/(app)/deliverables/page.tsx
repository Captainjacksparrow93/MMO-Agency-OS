import Link from "next/link";
import { ChevronLeft, ChevronRight, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TrackerTable } from "@/components/deliverables/tracker";
import { monthFromParams } from "@/components/calendar/calendar-view";
import { requirePermission } from "@/server/auth/session";
import { getTrackers } from "@/server/domain/deliverable/service";
import { nextMonth, prevMonth, TRACK_LABEL } from "@/server/domain/deliverable/schedule";
import { formatDate } from "@/lib/date";

export const metadata = { title: "Deliverables" };

/** All clients' trackers on one screen, most behind first (PLAN §5.2). */
export default async function DeliverablesPage({ searchParams }: PageProps<"/deliverables">) {
  const user = await requirePermission("workload.view");
  const sp = await searchParams;
  const month = monthFromParams(sp);
  const trackers = await getTrackers(user, { month });
  const label = formatDate(`${month}-01`).slice(3);
  const planned = trackers.reduce((a, t) => a + t.planned, 0);
  const delivered = trackers.reduce((a, t) => a + t.delivered, 0);
  const byStatus = trackers.reduce<Record<string, number>>(
    (a, t) => ({ ...a, [t.status]: (a[t.status] ?? 0) + 1 }),
    {},
  );
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Deliverables</h1>
          <p className="text-fg-muted text-sm">
            {planned ? (
              <>
                <b className="text-fg tabular font-mono">{delivered}</b> of{" "}
                <span className="tabular font-mono">{planned}</span> delivered across{" "}
                {trackers.length} clients ·{" "}
                {Object.entries(byStatus)
                  .map(
                    ([s, n]) => `${n} ${TRACK_LABEL[s as keyof typeof TRACK_LABEL].toLowerCase()}`,
                  )
                  .join(" · ")}
              </>
            ) : (
              "No plans for this month yet."
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" asChild>
            <Link href={`/deliverables?month=${prevMonth(month)}`} aria-label="Previous month">
              <ChevronLeft />
            </Link>
          </Button>
          <h2 className="min-w-28 text-center font-semibold">{label}</h2>
          <Button variant="ghost" size="icon" asChild>
            <Link href={`/deliverables?month=${nextMonth(month)}`} aria-label="Next month">
              <ChevronRight />
            </Link>
          </Button>
        </div>
      </header>
      {trackers.length === 0 ? (
        <EmptyState icon={Target} title={`No deliverable plans for ${label}`}>
          Set plans up on each client&apos;s Deliverables tab.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {trackers.map((t) => (
            <TrackerTable key={t.client.id} tracker={t} showClient />
          ))}
        </div>
      )}
    </div>
  );
}
