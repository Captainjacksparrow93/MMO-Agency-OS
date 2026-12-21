import type { Band } from "@/server/domain/health/score";
import { cn } from "@/lib/utils";

const BAND_CLS: Record<
  Band,
  { text: string; bg: string; border: string; stroke: string; label: string }
> = {
  green: {
    text: "text-success",
    bg: "bg-success/12",
    border: "border-success/30",
    stroke: "var(--success)",
    label: "Healthy",
  },
  amber: {
    text: "text-warning",
    bg: "bg-warning/12",
    border: "border-warning/30",
    stroke: "var(--warning)",
    label: "Watch",
  },
  red: {
    text: "text-danger",
    bg: "bg-danger/12",
    border: "border-danger/30",
    stroke: "var(--danger)",
    label: "At risk",
  },
};

/** Score + band, never colour alone (dot + number + word). */
export function HealthBadge({
  score,
  band,
  size = "md",
}: {
  score: number | null;
  band: Band | null;
  size?: "sm" | "md";
}) {
  if (score === null || !band)
    return (
      <span className="text-fg-subtle text-xs" title="Not enough data this month">
        —
      </span>
    );
  const c = BAND_CLS[band];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium",
        c.text,
        c.bg,
        c.border,
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
      )}
      data-testid="health-badge"
      title={`Health ${score}/100 · ${c.label}`}
    >
      <span className={cn("size-1.5 rounded-full", c.text.replace("text-", "bg-"))} aria-hidden />
      <span className="tabular font-mono">{score}</span>
      <span className="opacity-80">{c.label}</span>
    </span>
  );
}

/** Ring gauge for the big score. */
export function HealthGauge({ score, band }: { score: number | null; band: Band | null }) {
  const r = 42;
  const circ = 2 * Math.PI * r;
  const pct = score === null ? 0 : score / 100;
  return (
    <div className="relative size-28 shrink-0" data-testid="health-gauge">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--border-strong)" strokeWidth="8" />
        {band && (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={BAND_CLS[band].stroke}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${pct * circ} ${circ}`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-3xl font-semibold">{score ?? "—"}</span>
        <span className={cn("text-[11px]", band ? BAND_CLS[band].text : "text-fg-subtle")}>
          {band ? BAND_CLS[band].label : "No data"}
        </span>
      </div>
    </div>
  );
}

/** Tiny trend line (no chart library). Gaps where a month has no data. */
export function Sparkline({
  points,
  width = 120,
  height = 32,
  thresholds = { green: 80, amber: 60 },
  showLabels = false,
}: {
  points: { month: string; score: number | null }[];
  width?: number;
  height?: number;
  thresholds?: { green: number; amber: number };
  showLabels?: boolean;
}) {
  const pad = 3;
  const xs = (i: number) => pad + (i * (width - pad * 2)) / Math.max(1, points.length - 1);
  const ys = (s: number) => pad + ((100 - s) * (height - pad * 2)) / 100;
  const segs: string[] = [];
  let cur = "";
  points.forEach((p, i) => {
    if (p.score === null) {
      if (cur) segs.push(cur);
      cur = "";
      return;
    }
    cur += `${cur ? "L" : "M"}${xs(i).toFixed(1)},${ys(p.score).toFixed(1)}`;
  });
  if (cur) segs.push(cur);
  const last = [...points].reverse().find((p) => p.score !== null);
  const label = points.map((p) => `${p.month}: ${p.score ?? "—"}`).join(", ");
  return (
    <svg
      width={width}
      height={height + (showLabels ? 14 : 0)}
      role="img"
      aria-label={`Health trend ${label}`}
      className="overflow-visible"
    >
      <line
        x1={pad}
        x2={width - pad}
        y1={ys(thresholds.green)}
        y2={ys(thresholds.green)}
        stroke="var(--success)"
        strokeOpacity="0.25"
        strokeDasharray="2 3"
      />
      <line
        x1={pad}
        x2={width - pad}
        y1={ys(thresholds.amber)}
        y2={ys(thresholds.amber)}
        stroke="var(--warning)"
        strokeOpacity="0.25"
        strokeDasharray="2 3"
      />
      {segs.map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="1.75"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
      {points.map((p, i) =>
        p.score === null ? null : (
          <circle
            key={p.month}
            cx={xs(i)}
            cy={ys(p.score)}
            r={p === last ? 2.6 : 1.6}
            fill="var(--accent)"
          />
        ),
      )}
      {showLabels &&
        points.map((p, i) => (
          <text
            key={p.month}
            x={xs(i)}
            y={height + 12}
            textAnchor="middle"
            className="fill-[var(--fg-subtle)] font-mono text-[8px]"
          >
            {p.month.slice(5)}
          </text>
        ))}
    </svg>
  );
}
