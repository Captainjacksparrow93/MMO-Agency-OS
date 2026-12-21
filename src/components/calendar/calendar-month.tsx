"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { AlertTriangle, CornerDownRight, Zap } from "lucide-react";
import { rescheduleTaskAction } from "@/app/(app)/tasks/actions";
import { Avatar } from "@/components/ui/avatar";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { STATUS_CLASSES } from "@/components/ui/status-pill";
import { useToast } from "@/components/ui/toast";
import { SpillDialog } from "@/components/tasks/spill-dialog";
import type { CalendarItem } from "@/server/domain/task/calendar";
import { STATUS_META } from "@/server/domain/task/status";
import { addDays, daysBetween, formatDate } from "@/lib/date";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_PER_DAY = 4;

function Chip({
  item,
  href,
  draggable,
  onDragStart,
}: {
  item: CalendarItem;
  href: string;
  draggable: boolean;
  onDragStart: () => void;
}) {
  const c = STATUS_CLASSES[item.status];
  return (
    <Link
      href={href}
      scroll={false}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", item.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      data-task-code={item.code}
      title={`${item.code} · ${item.title} · ${STATUS_META[item.status].label}${item.dateKind === "due" ? " (due date)" : ""}`}
      className={cn(
        "group flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] leading-tight transition-colors",
        c.bg,
        c.border,
        "hover:brightness-125",
        draggable && "cursor-grab active:cursor-grabbing",
      )}
    >
      <span className={cn("size-1.5 shrink-0 rounded-full", c.dot)} aria-hidden />
      <span className="text-fg-muted shrink-0 font-mono text-[10px]">{item.code.slice(4)}</span>
      {item.platform && (
        <PlatformIcon platform={item.platform} className="text-fg-subtle size-3 shrink-0" />
      )}
      <span className="text-fg min-w-0 flex-1 truncate">{item.typeName}</span>
      {item.kind === "ADHOC" && (
        <Zap className="text-status-review size-3 shrink-0" aria-label="Ad-hoc" />
      )}
      {item.spilled && (
        <CornerDownRight className="text-warning size-3 shrink-0" aria-label="Spilled" />
      )}
      {item.overdue && (
        <AlertTriangle className="text-danger size-3 shrink-0" aria-label="Overdue" />
      )}
      {item.assignee && <Avatar user={item.assignee} size="xs" className="ring-1 ring-offset-0" />}
    </Link>
  );
}

/** Month calendar (PLAN §5.3): status colours, drag to reschedule, agenda on phones. */
export function CalendarMonth({
  month,
  grid,
  items,
  today,
  canSpill,
}: {
  month: string;
  grid: string[];
  items: CalendarItem[];
  today: string;
  canSpill: boolean;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const [, start] = useTransition();
  const [dragging, setDragging] = useState<CalendarItem | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [spill, setSpill] = useState<{ item: CalendarItem; newDue: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({}); // optimistic moves

  const hrefFor = (code: string) => {
    const p = new URLSearchParams(params.toString());
    p.set("task", code);
    return `${pathname}?${p}`;
  };
  const dateOf = (i: CalendarItem) => local[i.id] ?? i.date;
  const byDay = new Map<string, CalendarItem[]>();
  for (const i of items) byDay.set(dateOf(i), [...(byDay.get(dateOf(i)) ?? []), i]);

  const drop = (day: string) => {
    const item = dragging;
    setDragging(null);
    setOver(null);
    if (!item || day === dateOf(item)) return;
    if (day.slice(0, 7) !== item.date.slice(0, 7)) {
      if (!canSpill) {
        toast({ title: "Moving into another month is a spillover — ask a PM.", tone: "error" });
        return;
      }
      // Same shift applies to the due date.
      setSpill({ item, newDue: addDays(item.dueDate, daysBetween(item.date, day)) });
      return;
    }
    setLocal((l) => ({ ...l, [item.id]: day }));
    start(async () => {
      const res = await rescheduleTaskAction({ taskId: item.id, date: day });
      if (res.ok) toast({ title: `${item.code} moved to ${formatDate(day)}` });
      else {
        setLocal((l) => {
          const n = { ...l };
          delete n[item.id];
          return n;
        });
        toast({ title: res.error, tone: "error" });
      }
    });
  };

  const inMonth = (d: string) => d.slice(0, 7) === month;

  return (
    <>
      {/* Desktop / tablet grid */}
      <div
        className="border-border hidden overflow-hidden rounded-xl border md:block"
        data-testid="calendar-grid"
      >
        <div className="bg-surface-strong/60 border-border grid grid-cols-7 border-b">
          {WEEKDAYS.map((w) => (
            <div
              key={w}
              className="text-fg-subtle px-2 py-2 text-[11px] font-medium tracking-wide uppercase"
            >
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {grid.map((day) => {
            const list = byDay.get(day) ?? [];
            const show = expanded === day ? list : list.slice(0, MAX_PER_DAY);
            return (
              <div
                key={day}
                data-day={day}
                onDragOver={(e) => {
                  if (!dragging) return;
                  e.preventDefault();
                  setOver(day);
                }}
                onDragLeave={() => setOver((o) => (o === day ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  drop(day);
                }}
                className={cn(
                  "border-border min-h-28 space-y-1 border-r border-b p-1.5 [&:nth-child(7n)]:border-r-0",
                  !inMonth(day) && "bg-bg/40",
                  over === day &&
                    "bg-accent/10 outline-accent/50 outline outline-1 -outline-offset-1",
                )}
              >
                <p
                  className={cn(
                    "tabular mb-1 flex items-center justify-between font-mono text-[11px]",
                    inMonth(day) ? "text-fg-muted" : "text-fg-subtle/60",
                  )}
                >
                  <span
                    className={cn(
                      day === today &&
                        "bg-accent-gradient text-accent-fg rounded px-1.5 font-semibold",
                    )}
                  >
                    {Number(day.slice(8))}
                  </span>
                  {list.length > 0 && (
                    <span className="text-fg-subtle text-[10px]">{list.length}</span>
                  )}
                </p>
                {show.map((i) => (
                  <Chip
                    key={i.id}
                    item={i}
                    href={hrefFor(i.code)}
                    draggable={i.canMove}
                    onDragStart={() => setDragging(i)}
                  />
                ))}
                {list.length > MAX_PER_DAY && (
                  <button
                    type="button"
                    className="text-fg-subtle hover:text-fg w-full text-left text-[10px]"
                    onClick={() => setExpanded((e) => (e === day ? null : day))}
                  >
                    {expanded === day ? "Show less" : `+${list.length - MAX_PER_DAY} more`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Phone agenda */}
      <div className="space-y-4 md:hidden" data-testid="calendar-agenda">
        {grid
          .filter((d) => inMonth(d) && byDay.get(d)?.length)
          .map((day) => (
            <section key={day}>
              <h3
                className={cn(
                  "text-fg-muted mb-1.5 font-mono text-xs",
                  day === today && "text-accent",
                )}
              >
                {formatDate(day)} · {WEEKDAYS[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7]}
              </h3>
              <div className="space-y-1">
                {byDay.get(day)!.map((i) => (
                  <Chip
                    key={i.id}
                    item={i}
                    href={hrefFor(i.code)}
                    draggable={false}
                    onDragStart={() => {}}
                  />
                ))}
              </div>
            </section>
          ))}
        {!items.some((i) => inMonth(dateOf(i))) && (
          <p className="text-fg-subtle text-sm">Nothing this month.</p>
        )}
      </div>

      {spill && (
        <SpillDialog
          open
          onClose={() => setSpill(null)}
          taskIds={[spill.item.id]}
          codes={[spill.item.code]}
          fixedDate={spill.newDue}
        />
      )}
    </>
  );
}

export function CalendarLegend({
  legend,
  total,
}: {
  legend: Record<string, number>;
  total: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid="calendar-legend">
      <span className="text-fg-muted mr-1">
        <b className="text-fg tabular font-mono">{total}</b> this month
      </span>
      {Object.entries(legend)
        .filter(([, n]) => n > 0)
        .map(([s, n]) => {
          const c = STATUS_CLASSES[s as keyof typeof STATUS_CLASSES];
          return (
            <span
              key={s}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5",
                c.bg,
                c.border,
                c.text,
              )}
            >
              <span className={cn("size-1.5 rounded-full", c.dot)} />
              {STATUS_META[s as keyof typeof STATUS_META].label}
              <span className="tabular font-mono">{n}</span>
            </span>
          );
        })}
    </div>
  );
}
