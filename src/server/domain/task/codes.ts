/**
 * Universal task pattern (PLAN §3.2). Pure functions — unit-test friendly.
 *
 *   Regular: {CLIENT_CODE}-{YYMM}-{TYPE_CODE}-{NN}   e.g. BIO-2601-RL-03
 *   Ad-hoc:  {CLIENT_CODE}-{YYMM}-AH-{NN}            e.g. BIO-2601-AH-01
 *
 * NN is a per client/month/type sequence (zero-padded to 2, grows to 3+ if
 * ever needed). Sequences are minted atomically via TaskCodeCounter.
 */
export const ADHOC_TYPE_CODE = "AH";

export const CLIENT_CODE_RE = /^[A-Z]{3}$/;
export const TYPE_CODE_RE = /^[A-Z]{2}$/;
export const TASK_CODE_RE = /^([A-Z]{3})-(\d{2})(\d{2})-([A-Z]{2})-(\d{2,})$/;

export function formatTaskCode(args: {
  clientCode: string;
  yymm: string;
  typeCode: string;
  seq: number;
}): string {
  const { clientCode, yymm, typeCode, seq } = args;
  if (!CLIENT_CODE_RE.test(clientCode)) throw new Error(`Invalid client code: ${clientCode}`);
  if (!/^\d{4}$/.test(yymm)) throw new Error(`Invalid YYMM: ${yymm}`);
  if (!TYPE_CODE_RE.test(typeCode)) throw new Error(`Invalid type code: ${typeCode}`);
  if (!Number.isInteger(seq) || seq < 1) throw new Error(`Invalid sequence: ${seq}`);
  return `${clientCode}-${yymm}-${typeCode}-${String(seq).padStart(2, "0")}`;
}

export function parseTaskCode(code: string) {
  const m = TASK_CODE_RE.exec(code);
  if (!m) return null;
  return {
    clientCode: m[1]!,
    yy: m[2]!,
    mm: m[3]!,
    typeCode: m[4]!,
    seq: Number(m[5]),
    isAdhoc: m[4] === ADHOC_TYPE_CODE,
  };
}

export const PLATFORM_LABELS = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  LINKEDIN: "LinkedIn",
  YOUTUBE: "YouTube",
  X: "X",
  PINTEREST: "Pinterest",
  GOOGLE_BUSINESS: "Google Business",
  META_ADS: "Meta Ads",
  GOOGLE_ADS: "Google Ads",
  WEBSITE: "Website",
  OTHER: "Other",
} as const;

/** Auto title: `{Client} · {Platform} · {Type} #{NN} — {Topic}` */
export function formatTaskTitle(args: {
  clientName: string;
  platform?: keyof typeof PLATFORM_LABELS | null;
  typeName: string;
  seq: number;
  topic?: string | null;
}): string {
  const parts = [args.clientName];
  if (args.platform) parts.push(PLATFORM_LABELS[args.platform]);
  parts.push(`${args.typeName} #${args.seq}`);
  const base = parts.join(" · ");
  return args.topic?.trim() ? `${base} — ${args.topic.trim()}` : base;
}
