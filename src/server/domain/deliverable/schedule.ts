/**
 * Deliverable plan maths (PLAN §5). PURE module: rhythm dates, due dates,
 * tracker status. No DB.
 */
import { addDays, daysInMonth, isWeekend, weekday } from "../../../lib/date.ts";

const isOff = (d: string, holidays: Set<string>) => holidays.has(d);

/**
 * Spread `qty` publish dates across a month on the given weekdays
 * (0 = Sunday … 6 = Saturday), skipping holidays. No weekdays = every day
 * except Sunday. Falls back to any working day when the rhythm has too few
 * slots, and repeats days only when the month is genuinely too short.
 */
export function rhythmDates(
  month: string,
  qty: number,
  weekdays: number[] | undefined,
  holidays: string[] = [],
  /** Only use days on/after this date (e.g. today, when planning the current month). */
  startFrom?: string,
): string[] {
  if (qty <= 0) return [];
  const off = new Set(holidays);
  const all = Array.from(
    { length: daysInMonth(month) },
    (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
  ).filter((d) => !isOff(d, off) && (!startFrom || d >= startFrom));
  const rhythm = weekdays?.length
    ? all.filter((d) => weekdays.includes(weekday(d)))
    : all.filter((d) => weekday(d) !== 0);
  const pool =
    rhythm.length >= qty
      ? rhythm
      : all.filter((d) => weekday(d) !== 0).length >= qty
        ? all.filter((d) => weekday(d) !== 0)
        : all;
  if (!pool.length) return [];
  return Array.from({ length: qty }, (_, i) => pool[Math.floor((i * pool.length) / qty)]!);
}

/** Due date = `lead` working days before publish (skips weekends + holidays). */
export function dueBefore(publish: string, lead = 2, holidays: string[] = []): string {
  const off = new Set(holidays);
  let d = publish;
  let left = lead;
  while (left > 0) {
    d = addDays(d, -1);
    if (!isWeekend(d) && !off.has(d)) left--;
  }
  return d;
}

/** Same day-of-month next/previous month (clamped to month length). */
export function shiftMonth(key: string, months: number): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const ym = target.toISOString().slice(0, 7);
  const day = Math.min(d, daysInMonth(ym));
  return `${ym}-${String(day).padStart(2, "0")}`;
}

export function nextMonth(month: string): string {
  return shiftMonth(`${month}-01`, 1).slice(0, 7);
}
export function prevMonth(month: string): string {
  return shiftMonth(`${month}-01`, -1).slice(0, 7);
}

export type TrackStatus = "done" | "on_track" | "behind" | "at_risk" | "not_started";

/** How far through `month` we are on `today` (0 before it starts, 1 after it ends). */
export function monthElapsed(month: string, today: string): number {
  const tm = today.slice(0, 7);
  if (tm < month) return 0;
  if (tm > month) return 1;
  return Number(today.slice(8, 10)) / daysInMonth(month);
}

/**
 * On-track / behind indicator (PLAN §5.2). Compares the share delivered with
 * the share of the month gone by, with some slack for the last few days of
 * work that always land late in the month.
 */
export function trackStatus(
  delivered: number,
  planned: number,
  month: string,
  today: string,
): TrackStatus {
  if (planned <= 0) return "done";
  if (delivered >= planned) return "done";
  const expected = monthElapsed(month, today);
  if (expected === 0) return "not_started";
  const ratio = delivered / planned;
  // A month that's over and still short is a shortfall, not "on track".
  if (today.slice(0, 7) > month) return ratio >= 0.65 ? "behind" : "at_risk";
  if (ratio >= expected - 0.15) return "on_track";
  if (ratio >= expected - 0.35) return "behind";
  return "at_risk";
}

export const TRACK_LABEL: Record<TrackStatus, string> = {
  done: "Delivered",
  on_track: "On track",
  behind: "Behind",
  at_risk: "At risk",
  not_started: "Not started",
};

/** Sort key: most behind first (lower = worse). */
export function behindScore(
  delivered: number,
  planned: number,
  month: string,
  today: string,
): number {
  if (planned <= 0) return 1;
  return delivered / planned - monthElapsed(month, today);
}

/** Calendar grid for a month: Monday-start weeks covering every day of it. */
export function monthGrid(month: string): string[] {
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const lead = (weekday(first) + 6) % 7; // days since Monday
  const trail = (7 - ((weekday(last) + 6) % 7) - 1) % 7;
  const start = addDays(first, -lead);
  const total = lead + daysInMonth(month) + trail;
  return Array.from({ length: total }, (_, i) => addDays(start, i));
}
