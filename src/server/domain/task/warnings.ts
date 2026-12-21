/**
 * Soft mistake-proofing checks for new tasks (PLAN §8.7–8.9). PURE module.
 * Warnings never block on their own: the user sees them and confirms
 * ("Create anyway"). Hard rules (required fields) live in the Zod schemas.
 */
import { isWeekend } from "../../../lib/date.ts";

export type WarningRow = {
  clientId: string;
  typeCode: string;
  assigneeId: string | null;
  dueDate: string;
  publishDate: string | null;
};

export type WarningContext = {
  holidays: { date: string; name: string }[];
  /** Existing open tasks that could collide (same clients, relevant dates). */
  existing: { code: string; clientId: string; typeCode: string; publishDate: string | null }[];
  /** Open tasks already due per `${assigneeId}|${date}`. */
  loadByAssigneeDay: Record<string, number>;
  users: { id: string; name: string; dailyTaskLimit: number }[];
};

export type TaskWarning = { row: number; kind: WarningKind; message: string };
export type WarningKind = "weekend" | "holiday" | "publish_before_due" | "duplicate" | "workload";

export function taskWarnings(rows: WarningRow[], ctx: WarningContext): TaskWarning[] {
  const out: TaskWarning[] = [];
  const holiday = new Map(ctx.holidays.map((h) => [h.date, h.name]));
  const seen = new Map<string, number>();
  const load = { ...ctx.loadByAssigneeDay };

  rows.forEach((r, i) => {
    const n = i + 1;
    for (const [label, d] of [
      ["Due", r.dueDate],
      ["Publish", r.publishDate],
    ] as const) {
      if (!d) continue;
      if (holiday.has(d))
        out.push({
          row: n,
          kind: "holiday",
          message: `${label} date is a holiday (${holiday.get(d)})`,
        });
      else if (isWeekend(d))
        out.push({ row: n, kind: "weekend", message: `${label} date falls on a weekend` });
    }

    if (r.publishDate && r.publishDate < r.dueDate)
      out.push({
        row: n,
        kind: "publish_before_due",
        message: "Publish date is before the due date",
      });

    if (r.publishDate) {
      const key = `${r.clientId}|${r.typeCode}|${r.publishDate}`;
      const clash = ctx.existing.find(
        (e) =>
          e.clientId === r.clientId && e.typeCode === r.typeCode && e.publishDate === r.publishDate,
      );
      if (clash)
        out.push({
          row: n,
          kind: "duplicate",
          message: `${clash.code} already publishes the same type on this date`,
        });
      const prev = seen.get(key);
      if (prev)
        out.push({
          row: n,
          kind: "duplicate",
          message: `Same type and publish date as row ${prev}`,
        });
      else seen.set(key, n);
    }

    if (r.assigneeId) {
      const key = `${r.assigneeId}|${r.dueDate}`;
      load[key] = (load[key] ?? 0) + 1;
      const user = ctx.users.find((u) => u.id === r.assigneeId);
      if (user && load[key]! > user.dailyTaskLimit && load[key]! - 1 === user.dailyTaskLimit)
        out.push({
          row: n,
          kind: "workload",
          message: `${user.name} would have ${load[key]} tasks due that day (limit ${user.dailyTaskLimit})`,
        });
    }
  });
  return out;
}
