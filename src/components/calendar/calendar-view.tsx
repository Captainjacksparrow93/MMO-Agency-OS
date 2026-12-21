import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CurrentUser } from "@/server/auth/session";
import { getCalendar, type CalendarFilters } from "@/server/domain/task/calendar";
import { nextMonth, prevMonth } from "@/server/domain/deliverable/schedule";
import { formatDate, monthKey, todayKey } from "@/lib/date";
import { Button } from "@/components/ui/button";
import { CalendarLegend, CalendarMonth } from "./calendar-month";

export function monthFromParams(sp: Record<string, string | string[] | undefined>) {
  const m =
    typeof sp.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : null;
  return m ?? monthKey(todayKey());
}

/** Month header + legend + grid. Month nav keeps the other query params. */
export async function CalendarView({
  user,
  filters,
  basePath,
  sp,
  children,
}: {
  user: CurrentUser;
  filters: CalendarFilters;
  basePath: string;
  sp: Record<string, string | string[] | undefined>;
  children?: React.ReactNode;
}) {
  const cal = await getCalendar(user, filters);
  const href = (month: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp))
      if (typeof v === "string" && k !== "task" && k !== "month") p.set(k, v);
    p.set("month", month);
    return `${basePath}?${p}`;
  };
  const thisMonth = monthKey(todayKey());
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" asChild>
            <Link href={href(prevMonth(filters.month))} aria-label="Previous month" scroll={false}>
              <ChevronLeft />
            </Link>
          </Button>
          <h2 className="min-w-32 text-center text-lg font-semibold" data-testid="calendar-month">
            {formatDate(`${filters.month}-01`).slice(3)}
          </h2>
          <Button variant="ghost" size="icon" asChild>
            <Link href={href(nextMonth(filters.month))} aria-label="Next month" scroll={false}>
              <ChevronRight />
            </Link>
          </Button>
          {filters.month !== thisMonth && (
            <Link
              href={href(thisMonth)}
              className="text-accent text-xs hover:underline"
              scroll={false}
            >
              Today
            </Link>
          )}
        </div>
        {children}
      </div>
      <CalendarLegend legend={cal.legend} total={cal.total} />
      <CalendarMonth
        month={filters.month}
        grid={cal.grid}
        items={cal.items}
        today={cal.today}
        canSpill={cal.canSpill}
      />
      <p className="text-fg-subtle text-[11px]">
        Tasks sit on their publish date (or due date when they aren&apos;t published). Drag to
        reschedule within the month; dropping into another month asks for a spillover reason.
      </p>
    </section>
  );
}
