/**
 * Bulk "New Task" table helpers (PLAN §7.4). PURE module: parses rows pasted
 * from Google Sheets / Excel (tab-separated) into draft rows, resolving types,
 * platforms, people and dates by forgiving matching. Validation proper happens
 * with Zod in the domain service; this only turns text into best-guess values
 * and reports what it couldn't understand.
 */
import type { Platform, Priority } from "../../../generated/prisma/enums.ts";
import { PLATFORM_LABELS } from "./codes.ts";

export type DraftRow = {
  typeCode: string;
  platform: Platform | "";
  topic: string;
  assigneeId: string;
  dueDate: string; // YYYY-MM-DD or ""
  publishDate: string;
  priority: Priority;
  requiresPublishing: boolean;
  brief: string;
  /** Plan line this row fulfils (generated from the deliverable plan). */
  deliverableLineId?: string;
};

/** Column order of the bulk table, also the expected order of pasted cells. */
export const ROW_COLUMNS = [
  "typeCode",
  "platform",
  "topic",
  "assigneeId",
  "dueDate",
  "publishDate",
  "priority",
  "brief",
] as const;

export type RowContext = {
  types: { code: string; name: string; defaultRequiresPublishing: boolean }[];
  users: { id: string; name: string; email: string }[];
  /** Today's IST date key, used to complete dates typed without a year. */
  today: string;
};

const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[\s_\-.]+/g, "");

export function matchType(value: string, ctx: RowContext): string | null {
  const v = norm(value);
  if (!v) return null;
  const t =
    ctx.types.find((t) => norm(t.code) === v) ??
    ctx.types.find((t) => norm(t.name) === v) ??
    ctx.types.find((t) => norm(t.name) === v.replace(/s$/, "")) ?? // "Reels" → Reel
    ctx.types.find((t) => norm(t.name).startsWith(v));
  return t?.code ?? null;
}

const PLATFORM_ALIASES: Record<string, Platform> = {
  ig: "INSTAGRAM",
  insta: "INSTAGRAM",
  fb: "FACEBOOK",
  li: "LINKEDIN",
  yt: "YOUTUBE",
  twitter: "X",
  gmb: "GOOGLE_BUSINESS",
  google: "GOOGLE_BUSINESS",
  meta: "META_ADS",
  metaads: "META_ADS",
  googleads: "GOOGLE_ADS",
  web: "WEBSITE",
  site: "WEBSITE",
};

export function matchPlatform(value: string): Platform | null {
  const v = norm(value);
  if (!v) return null;
  for (const [key, label] of Object.entries(PLATFORM_LABELS)) {
    if (norm(key) === v || norm(label) === v) return key as Platform;
  }
  return PLATFORM_ALIASES[v] ?? null;
}

export function matchUser(value: string, ctx: RowContext): string | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  const u =
    ctx.users.find((u) => u.email.toLowerCase() === v) ??
    ctx.users.find((u) => u.name.toLowerCase() === v) ??
    ctx.users.find((u) => u.name.toLowerCase().split(/\s+/)[0] === v) ??
    ctx.users.find((u) => u.email.toLowerCase().split("@")[0] === v);
  return u?.id ?? null;
}

const PRIORITIES: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

export function matchPriority(value: string): Priority | null {
  const v = norm(value);
  if (!v) return null;
  if (v === "med" || v === "normal") return "MEDIUM";
  if (v === "p1") return "URGENT";
  if (v === "p2") return "HIGH";
  if (v === "p3") return "MEDIUM";
  if (v === "p4") return "LOW";
  return PRIORITIES.find((p) => norm(p) === v || norm(p).startsWith(v)) ?? null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function validKey(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // e.g. 31 Feb
  return dt.toISOString().slice(0, 10);
}

/**
 * Accepts the formats people actually type in India-based sheets:
 * 2026-01-15 · 15/01/2026 · 15-1-26 · 15.01.2026 · 15 Jan 2026 · 15 Jan · Jan 15.
 * Day-first, never month-first, for numeric dates.
 */
export function parseLooseDate(value: string, today: string): string | null {
  const v = value.trim().toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ");
  if (!v) return null;
  const year = Number(today.slice(0, 4));
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v))) return validKey(+m[1]!, +m[2]!, +m[3]!);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(v))) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : year;
    return validKey(y, +m[2]!, +m[1]!);
  }
  if ((m = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]* ?(\d{4})?$/.exec(v))) {
    const mi = MONTHS.indexOf(m[2]!);
    return mi < 0 ? null : validKey(m[3] ? +m[3] : year, mi + 1, +m[1]!);
  }
  if ((m = /^([a-z]{3})[a-z]* (\d{1,2})(?:st|nd|rd|th)? ?(\d{4})?$/.exec(v))) {
    const mi = MONTHS.indexOf(m[1]!);
    return mi < 0 ? null : validKey(m[3] ? +m[3] : year, mi + 1, +m[2]!);
  }
  return null;
}

export function emptyRow(defaults: Partial<DraftRow> = {}): DraftRow {
  return {
    typeCode: "",
    platform: "",
    topic: "",
    assigneeId: "",
    dueDate: "",
    publishDate: "",
    priority: "MEDIUM",
    requiresPublishing: true,
    brief: "",
    ...defaults,
  };
}

export type ParsedPaste = { rows: DraftRow[]; problems: string[] };

const HEADER_WORDS = new Set(["type", "platform", "topic", "assignee", "due", "duedate", "brief"]);

/**
 * Parse tab-separated text (copied cells). Cells follow ROW_COLUMNS order.
 * A header row is detected and skipped. Unknown values are left blank and
 * reported so the user can fix them in the table before saving.
 */
export function parseSheetPaste(text: string, ctx: RowContext): ParsedPaste {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  const rows: DraftRow[] = [];
  const problems: string[] = [];
  lines.forEach((line, i) => {
    const cells = line.split("\t");
    if (i === 0 && cells.some((c) => HEADER_WORDS.has(norm(c)))) return;
    const get = (col: (typeof ROW_COLUMNS)[number]) => cells[ROW_COLUMNS.indexOf(col)] ?? "";
    const n = rows.length + 1;
    const row = emptyRow();

    const typeRaw = get("typeCode");
    const type = matchType(typeRaw, ctx);
    if (type) {
      row.typeCode = type;
      row.requiresPublishing =
        ctx.types.find((t) => t.code === type)?.defaultRequiresPublishing ?? true;
    } else if (typeRaw.trim()) problems.push(`Row ${n}: unknown type "${typeRaw.trim()}"`);

    const platRaw = get("platform");
    const plat = matchPlatform(platRaw);
    if (plat) row.platform = plat;
    else if (platRaw.trim()) problems.push(`Row ${n}: unknown platform "${platRaw.trim()}"`);

    row.topic = get("topic").trim();

    const userRaw = get("assigneeId");
    const user = matchUser(userRaw, ctx);
    if (user) row.assigneeId = user;
    else if (userRaw.trim()) problems.push(`Row ${n}: unknown person "${userRaw.trim()}"`);

    for (const col of ["dueDate", "publishDate"] as const) {
      const raw = get(col);
      const d = parseLooseDate(raw, ctx.today);
      if (d) row[col] = d;
      else if (raw.trim()) problems.push(`Row ${n}: can't read date "${raw.trim()}"`);
    }

    const prRaw = get("priority");
    const pr = matchPriority(prRaw);
    if (pr) row.priority = pr;
    else if (prRaw.trim()) problems.push(`Row ${n}: unknown priority "${prRaw.trim()}"`);

    row.brief = get("brief").trim();
    rows.push(row);
  });
  return { rows, problems };
}

export type RowField = keyof DraftRow;

/**
 * Required fields for every task (PLAN §3.2): type, platform (if the type is
 * social), assignee, due date, publish date (if it gets published), priority,
 * brief. Returns field → message; empty object when the row is complete.
 */
export function rowFieldErrors(
  row: Omit<DraftRow, "platform"> & { platform: string | null },
  type: { isSocial: boolean } | undefined,
): Partial<Record<RowField, string>> {
  const e: Partial<Record<RowField, string>> = {};
  if (!row.typeCode) e.typeCode = "Pick a type";
  else if (!type) e.typeCode = "Unknown or inactive type";
  if (type?.isSocial && !row.platform) e.platform = "Platform is required for this type";
  if (!row.assigneeId) e.assigneeId = "Assign someone";
  if (!row.dueDate) e.dueDate = "Due date is required";
  if (row.requiresPublishing && !row.publishDate) e.publishDate = "Publish date is required";
  if (!row.priority) e.priority = "Pick a priority";
  if (row.brief.trim().length < 3) e.brief = "Write a short brief";
  return e;
}
