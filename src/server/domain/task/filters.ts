/**
 * Tasks page URL state (PLAN §7.2): tab (date range), view and combinable
 * filters, all kept in the query string so a filtered view can be shared or
 * bookmarked. PURE module: parsing + date-range maths only.
 */
import type { Platform, Priority, TaskKind, TaskStatus } from "../../../generated/prisma/enums.ts";
import {
  Platform as PlatformEnum,
  Priority as PriorityEnum,
  TaskStatus as StatusEnum,
} from "../../../generated/prisma/enums.ts";
import { addDays, daysInMonth, monthKey, weekday } from "../../../lib/date.ts";

export const TABS = [
  { id: "today", label: "Today" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "dayafter", label: "Day after" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "custom", label: "Custom" },
  { id: "all", label: "All dates" },
  { id: "adhoc", label: "Ad-hoc" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

export const VIEWS = [
  { id: "person", label: "By person" },
  { id: "status", label: "By status" },
  { id: "list", label: "List" },
] as const;
export type ViewId = (typeof VIEWS)[number]["id"];

export type TaskFilters = {
  tab: TabId;
  view: ViewId;
  from?: string;
  to?: string;
  client?: string; // client code
  assignee?: string; // user id or "none"
  status?: TaskStatus | "OPEN";
  kind?: TaskKind;
  type?: string;
  platform?: Platform;
  priority?: Priority;
  overdue: boolean;
  spilled: boolean;
  q?: string;
};

type Params = Record<string, string | string[] | undefined>;
const one = (p: Params, k: string) => {
  const v = p[k];
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim() : undefined;
};
const isKey = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function parseTaskFilters(params: Params): TaskFilters {
  const tab = TABS.some((t) => t.id === one(params, "tab"))
    ? (one(params, "tab") as TabId)
    : "today";
  const view = VIEWS.some((v) => v.id === one(params, "view"))
    ? (one(params, "view") as ViewId)
    : "person";
  const status = one(params, "status");
  const kind = one(params, "kind");
  const platform = one(params, "platform");
  const priority = one(params, "priority");
  const client = one(params, "client")?.toUpperCase();
  const type = one(params, "type")?.toUpperCase();
  return {
    tab,
    view,
    from: isKey(one(params, "from")) ? one(params, "from") : undefined,
    to: isKey(one(params, "to")) ? one(params, "to") : undefined,
    client: client && /^[A-Z]{3}$/.test(client) ? client : undefined,
    assignee: one(params, "assignee"),
    status:
      status === "OPEN" || (status && status in StatusEnum)
        ? (status as TaskStatus | "OPEN")
        : undefined,
    kind: kind === "REGULAR" || kind === "ADHOC" ? kind : undefined,
    type: type && /^[A-Z]{2}$/.test(type) ? type : undefined,
    platform: platform && platform in PlatformEnum ? (platform as Platform) : undefined,
    priority: priority && priority in PriorityEnum ? (priority as Priority) : undefined,
    overdue: one(params, "overdue") === "1",
    spilled: one(params, "spilled") === "1",
    q: one(params, "q")?.slice(0, 100),
  };
}

/** Serialise filters back to a query string, dropping defaults. */
export function filtersToQuery(f: Partial<TaskFilters>): string {
  const q = new URLSearchParams();
  if (f.tab && f.tab !== "today") q.set("tab", f.tab);
  if (f.view && f.view !== "person") q.set("view", f.view);
  for (const k of [
    "from",
    "to",
    "client",
    "assignee",
    "status",
    "kind",
    "type",
    "platform",
    "priority",
    "q",
  ] as const) {
    const v = f[k];
    if (v) q.set(k, v);
  }
  if (f.overdue) q.set("overdue", "1");
  if (f.spilled) q.set("spilled", "1");
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** Monday of the IST week containing `day`. */
export function weekStart(day: string): string {
  const w = weekday(day); // 0 Sun … 6 Sat
  return addDays(day, w === 0 ? -6 : 1 - w);
}

/** Inclusive date range for a tab, or null for "no date limit". */
export function tabRange(f: Pick<TaskFilters, "tab" | "from" | "to">, today: string) {
  switch (f.tab) {
    case "today":
      return { from: today, to: today };
    case "tomorrow": {
      const d = addDays(today, 1);
      return { from: d, to: d };
    }
    case "dayafter": {
      const d = addDays(today, 2);
      return { from: d, to: d };
    }
    case "week": {
      const from = weekStart(today);
      return { from, to: addDays(from, 6) };
    }
    case "month": {
      const m = monthKey(today);
      return { from: `${m}-01`, to: `${m}-${String(daysInMonth(m)).padStart(2, "0")}` };
    }
    case "custom": {
      const from = f.from ?? today;
      const to = f.to && f.to >= from ? f.to : from;
      return { from, to };
    }
    default:
      return null;
  }
}

/** Command-center time toggle (PLAN §7.1). */
export const PERIODS = [
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "all", label: "All time" },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

export function periodRange(period: PeriodId, today: string) {
  if (period === "all") return null;
  return tabRange({ tab: period }, today);
}

const PRIORITY_RANK: Record<Priority, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/** Sort for person cards: overdue first, then due date, due time, priority. */
export function compareTasks(
  a: { dueDate: string; dueTime: string | null; priority: Priority; overdue: boolean },
  b: { dueDate: string; dueTime: string | null; priority: Priority; overdue: boolean },
) {
  if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
  const at = a.dueTime ?? "99:99";
  const bt = b.dueTime ?? "99:99";
  if (at !== bt) return at < bt ? -1 : 1;
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
}
