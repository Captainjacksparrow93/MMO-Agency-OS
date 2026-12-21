/**
 * Client health score (PLAN §7.5). PURE module.
 *
 * Each factor yields a 0–1 score, or null when there's no data for it this
 * month (e.g. nothing was sent to the client yet). Null factors are left out
 * and the remaining weights re-normalised, so a quiet month isn't punished.
 */

export type HealthWeights = {
  onTime: number;
  completion: number;
  overdue: number;
  revisionRate: number;
  approvalTurnaround: number;
  spillovers: number;
  manualRating: number;
};

export const DEFAULT_WEIGHTS: HealthWeights = {
  onTime: 30,
  completion: 20,
  overdue: 15,
  revisionRate: 10,
  approvalTurnaround: 10,
  spillovers: 5,
  manualRating: 10,
};

export type HealthInputs = {
  /** Tasks for the month that are done, and how many of those were done by their date. */
  done: number;
  doneOnTime: number;
  /** Open tasks already past their date (count as late for on-time %). */
  lateOpen: number;
  /** Deliverable plan. */
  planned: number;
  delivered: number;
  /** 0–1 share of the month gone by. */
  elapsed: number;
  /** Open tasks this month, and how many are overdue. */
  open: number;
  overdue: number;
  /** Client review rounds this month. */
  sentToClient: number;
  clientRevisions: number;
  /** Days from "sent to client" to the client's answer. */
  turnaroundDays: number[];
  /** Spillovers this month, split by who caused them. */
  spillsClient: number;
  spillsAgency: number;
  totalTasks: number;
  /** PM relationship rating 1–5. */
  manualRating: number | null;
};

export type FactorKey = keyof HealthWeights;

export type Factor = {
  key: FactorKey;
  label: string;
  /** 0–1, or null when there's no data. */
  score: number | null;
  /** Human value shown next to the score, e.g. "18/20 on time". */
  value: string;
  weight: number;
};

export const FACTOR_LABEL: Record<FactorKey, string> = {
  onTime: "On-time delivery",
  completion: "Deliverables vs plan",
  overdue: "Overdue tasks",
  revisionRate: "Client revision rate",
  approvalTurnaround: "Client approval turnaround",
  spillovers: "Spillovers",
  manualRating: "PM relationship rating",
};

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function healthFactors(i: HealthInputs, w: HealthWeights = DEFAULT_WEIGHTS): Factor[] {
  const f = (key: FactorKey, score: number | null, value: string): Factor => ({
    key,
    label: FACTOR_LABEL[key],
    score: score === null ? null : clamp(score),
    value,
    weight: w[key],
  });
  const onTimeDen = i.done + i.lateOpen;
  const avgTurn = i.turnaroundDays.length
    ? i.turnaroundDays.reduce((a, b) => a + b, 0) / i.turnaroundDays.length
    : null;
  const spills = i.spillsClient + i.spillsAgency;
  return [
    f(
      "onTime",
      onTimeDen ? i.doneOnTime / onTimeDen : null,
      onTimeDen ? `${i.doneOnTime}/${onTimeDen} on time` : "No deliveries yet",
    ),
    f(
      "completion",
      i.planned && i.elapsed > 0 ? i.delivered / i.planned / Math.max(i.elapsed, 0.1) : null,
      i.planned
        ? `${i.delivered}/${i.planned} delivered (${pct(i.elapsed)} of month gone)`
        : "No plan",
    ),
    f(
      "overdue",
      i.open ? 1 - i.overdue / i.open : null,
      i.open ? `${i.overdue} of ${i.open} open tasks overdue` : "No open tasks",
    ),
    f(
      "revisionRate",
      i.sentToClient ? 1 - i.clientRevisions / i.sentToClient : null,
      i.sentToClient
        ? `${i.clientRevisions} change request${i.clientRevisions === 1 ? "" : "s"} / ${i.sentToClient} sent`
        : "Nothing sent yet",
    ),
    f(
      "approvalTurnaround",
      avgTurn === null ? null : avgTurn <= 2 ? 1 : avgTurn >= 10 ? 0 : 1 - (avgTurn - 2) / 8,
      avgTurn === null ? "No client answers yet" : `${avgTurn.toFixed(1)} days on average`,
    ),
    f(
      "spillovers",
      i.totalTasks ? 1 - (spills / i.totalTasks) * 2 : null,
      i.totalTasks
        ? `${spills} spilled (${i.spillsClient} client-caused, ${i.spillsAgency} agency-caused)`
        : "No tasks",
    ),
    f(
      "manualRating",
      i.manualRating ? (i.manualRating - 1) / 4 : null,
      i.manualRating ? `${i.manualRating}/5` : "Not rated",
    ),
  ];
}

/** Weighted score 0–100 over factors that have data; null when none do. */
export function healthScore(factors: Factor[]): number | null {
  const used = factors.filter((f) => f.score !== null && f.weight > 0);
  const total = used.reduce((a, f) => a + f.weight, 0);
  if (!total) return null;
  return Math.round((100 * used.reduce((a, f) => a + f.weight * f.score!, 0)) / total);
}

export type Band = "green" | "amber" | "red";
export function healthBand(score: number | null, t = { green: 80, amber: 60 }): Band | null {
  if (score === null) return null;
  return score >= t.green ? "green" : score >= t.amber ? "amber" : "red";
}

export const HEALTH_FLAGS = {
  PAYMENT_PENDING: "Payment pending",
  UNHAPPY: "Unhappy",
  RENEWAL_DUE: "Renewal due",
} as const;
export type HealthFlag = keyof typeof HEALTH_FLAGS;

/** SOP first-pass rate: share of internally approved tasks that never went back for an internal revision. */
export function firstPassRate(
  approved: { taskId: string; hadInternalRevision: boolean }[],
): number | null {
  if (!approved.length) return null;
  return approved.filter((a) => !a.hadInternalRevision).length / approved.length;
}
