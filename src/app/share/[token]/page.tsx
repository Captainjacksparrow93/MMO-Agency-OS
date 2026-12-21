import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ClientLogo } from "@/components/ui/client-logo";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { STATUS_CLASSES } from "@/components/ui/status-pill";
import { getSharedCalendar } from "@/server/domain/task/calendar";
import { nextMonth, prevMonth } from "@/server/domain/deliverable/schedule";
import { formatDate, monthKey, todayKey } from "@/lib/date";
import { cn } from "@/lib/utils";

export const metadata = { title: "Content calendar", robots: { index: false, follow: false } };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Read-only monthly calendar shared with the client (PLAN §5.3). Anyone with
 * the secret link can view it; no login, nothing internal is shown.
 */
export default async function SharePage({ params, searchParams }: PageProps<"/share/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const month =
    typeof sp.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month)
      ? sp.month
      : monthKey(todayKey());
  const data = await getSharedCalendar(token, month);
  if (!data) notFound();
  const byDay = new Map<string, typeof data.items>();
  for (const i of data.items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);
  const inMonth = (d: string) => d.slice(0, 7) === month;
  const counts = data.items
    .filter((i) => inMonth(i.date))
    .reduce<Record<string, number>>((a, i) => ({ ...a, [i.label]: (a[i.label] ?? 0) + 1 }), {});
  const label = formatDate(`${month}-01`).slice(3);

  return (
    <main className="bg-grid min-h-dvh px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ClientLogo client={data.client} size="lg" />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{data.client.name}</h1>
              <p className="text-fg-muted text-sm">Content calendar · shared by Monk Media One</p>
            </div>
          </div>
          <Logo />
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link
              href={`/share/${token}?month=${prevMonth(month)}`}
              aria-label="Previous month"
              className="hover:bg-surface-hover rounded-md p-1.5"
            >
              <ChevronLeft className="size-5" />
            </Link>
            <h2 className="min-w-32 text-center text-lg font-semibold" data-testid="share-month">
              {label}
            </h2>
            <Link
              href={`/share/${token}?month=${nextMonth(month)}`}
              aria-label="Next month"
              className="hover:bg-surface-hover rounded-md p-1.5"
            >
              <ChevronRight className="size-5" />
            </Link>
          </div>
          <p className="text-fg-muted text-xs">
            {Object.entries(counts)
              .map(([l, n]) => `${n} ${l.toLowerCase()}`)
              .join(" · ") || "Nothing planned"}
          </p>
        </div>

        <div className="border-border hidden overflow-hidden rounded-xl border md:block">
          <div className="bg-surface-strong/60 border-border grid grid-cols-7 border-b">
            {WEEKDAYS.map((w) => (
              <div key={w} className="text-fg-subtle px-2 py-2 text-[11px] font-medium uppercase">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {data.grid.map((day) => (
              <div
                key={day}
                className={cn(
                  "border-border min-h-28 space-y-1 border-r border-b p-1.5 [&:nth-child(7n)]:border-r-0",
                  !inMonth(day) && "bg-bg/40",
                )}
              >
                <p
                  className={cn(
                    "tabular font-mono text-[11px]",
                    inMonth(day) ? "text-fg-muted" : "text-fg-subtle/60",
                  )}
                >
                  {Number(day.slice(8))}
                </p>
                {(byDay.get(day) ?? []).map((i) => (
                  <Item key={i.id} i={i} />
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 md:hidden">
          {data.grid
            .filter((d) => inMonth(d) && byDay.get(d)?.length)
            .map((day) => (
              <section key={day}>
                <h3 className="text-fg-muted mb-1.5 font-mono text-xs">{formatDate(day)}</h3>
                <div className="space-y-1">
                  {byDay.get(day)!.map((i) => (
                    <Item key={i.id} i={i} />
                  ))}
                </div>
              </section>
            ))}
        </div>
        <p className="text-fg-subtle text-center text-[11px]">
          Read-only view. Reply to your account manager with any changes.
        </p>
      </div>
    </main>
  );
}

function Item({
  i,
}: {
  i: NonNullable<Awaited<ReturnType<typeof getSharedCalendar>>>["items"][number];
}) {
  const c = STATUS_CLASSES[i.status];
  const body = (
    <>
      {i.platform && (
        <PlatformIcon platform={i.platform} className="text-fg-subtle size-3 shrink-0" />
      )}
      <span className="min-w-0 flex-1">
        <span className="text-fg block truncate">{i.title}</span>
        <span className="text-fg-subtle block text-[10px]">
          {i.typeName} · {i.label}
        </span>
      </span>
      {i.liveUrl && <ExternalLink className="text-accent size-3 shrink-0" />}
    </>
  );
  const cls = cn(
    "flex items-start gap-1.5 rounded-md border px-1.5 py-1 text-[11px] leading-tight",
    c.bg,
    c.border,
  );
  return i.liveUrl ? (
    <a href={i.liveUrl} target="_blank" rel="noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <div className={cls} data-testid="share-item">
      {body}
    </div>
  );
}
