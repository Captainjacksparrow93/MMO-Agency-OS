/**
 * Date helpers. Rule: store timestamps in UTC, display and do calendar maths
 * in Asia/Kolkata (IST, UTC+05:30, no DST). Pure — safe for client and server.
 *
 * "Calendar dates" (due/publish dates) are stored as Postgres DATE and
 * represented in JS as a Date at 00:00 UTC of that day. Use `toDateKey`
 * / `fromDateKey` to move between that and "YYYY-MM-DD" strings.
 */
export const APP_TIMEZONE = "Asia/Kolkata";

const partsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's date in IST as "YYYY-MM-DD". */
export function todayKey(now: Date = new Date()): string {
  return partsFmt.format(now); // en-CA formats as YYYY-MM-DD
}

/** The IST calendar day of an instant, as "YYYY-MM-DD". */
export function istDateKey(instant: Date): string {
  return partsFmt.format(instant);
}

/** A DATE column value (00:00 UTC) → "YYYY-MM-DD". */
export function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" → Date at 00:00 UTC, suitable for a DATE column. */
export function fromDateKey(key: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new Error(`Invalid date key: ${key}`);
  return new Date(`${key}T00:00:00.000Z`);
}

export function addDays(key: string, days: number): string {
  const d = fromDateKey(key);
  d.setUTCDate(d.getUTCDate() + days);
  return toDateKey(d);
}

/** "YYYY-MM" of a date key. */
export function monthKey(key: string): string {
  return key.slice(0, 7);
}

/** "YYMM" used in task codes, e.g. 2026-01-15 → "2601". */
export function yymm(key: string): string {
  return key.slice(2, 4) + key.slice(5, 7);
}

/** 0 = Sunday … 6 = Saturday for a date key. */
export function weekday(key: string): number {
  return fromDateKey(key).getUTCDay();
}

export function isWeekend(key: string): boolean {
  const w = weekday(key);
  return w === 0 || w === 6;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const displayDate = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC", // date keys are already IST calendar days
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const displayDateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIMEZONE,
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/** Format a calendar date (DATE column or key): "05 Jan 2026". */
export function formatDate(d: Date | string): string {
  return displayDate.format(typeof d === "string" ? fromDateKey(d) : d);
}

/** Format a UTC timestamp in IST: "05 Jan, 03:30 pm". */
export function formatDateTime(d: Date): string {
  return displayDateTime.format(d);
}
