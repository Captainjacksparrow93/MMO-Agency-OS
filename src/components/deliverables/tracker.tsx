import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ClientLogo } from "@/components/ui/client-logo";
import { ProgressBar } from "@/components/ui/progress-bar";
import type { ClientTracker } from "@/server/domain/deliverable/service";
import { TRACK_LABEL, type TrackStatus } from "@/server/domain/deliverable/schedule";
import { cn } from "@/lib/utils";

export const TRACK_TONE: Record<
  TrackStatus,
  "success" | "accent" | "warning" | "danger" | "neutral"
> = {
  done: "success",
  on_track: "accent",
  behind: "warning",
  at_risk: "danger",
  not_started: "neutral",
};

export function TrackBadge({ status }: { status: TrackStatus }) {
  return (
    <Badge tone={TRACK_TONE[status]} data-testid="track-status">
      {status === "behind" || status === "at_risk" ? "● " : ""}
      {TRACK_LABEL[status]}
    </Badge>
  );
}

const COLS = [
  ["inProgress", "In progress", "text-status-progress"],
  ["inReview", "In review", "text-status-review"],
  ["approved", "Approved", "text-status-approved"],
  ["published", "Published", "text-status-published"],
  ["spilled", "Spilled", "text-warning"],
] as const;

/** Deliverables tracker for one client (PLAN §5.2). */
export function TrackerTable({
  tracker,
  showClient = false,
}: {
  tracker: ClientTracker;
  showClient?: boolean;
}) {
  return (
    <div className="border-border overflow-x-auto rounded-xl border" data-testid="tracker">
      {showClient && (
        <Link
          href={`/clients/${tracker.client.code}?tab=deliverables&month=${tracker.month}`}
          className="hover:bg-surface-hover border-border flex items-center gap-3 border-b px-4 py-3"
        >
          <ClientLogo client={tracker.client} size="sm" />
          <span className="flex-1 font-medium">{tracker.client.name}</span>
          <span className="text-fg-muted tabular font-mono text-xs">
            {tracker.delivered}/{tracker.planned} · {tracker.pct}%
          </span>
          <TrackBadge status={tracker.status} />
        </Link>
      )}
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="text-fg-subtle border-border border-b text-left text-[11px] uppercase">
            <th className="px-4 py-2 font-medium">Deliverable</th>
            <th className="px-2 py-2 text-right font-medium">Planned</th>
            {COLS.map(([, l]) => (
              <th key={l} className="px-2 py-2 text-right font-medium">
                {l}
              </th>
            ))}
            <th className="w-40 px-3 py-2 font-medium">Progress</th>
            <th className="px-3 py-2 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {tracker.lines.map((l) => {
            const missing = l.planned - l.created;
            return (
              <tr key={l.id} className="border-border border-b last:border-0">
                <td className="px-4 py-2">
                  {l.label}
                  {missing > 0 && (
                    <span className="text-warning ml-2 text-[11px]">{missing} not created yet</span>
                  )}
                </td>
                <td className="tabular px-2 py-2 text-right font-mono">{l.planned}</td>
                {COLS.map(([k, , tone]) => (
                  <td
                    key={k}
                    className={cn(
                      "tabular px-2 py-2 text-right font-mono",
                      l[k] ? tone : "text-fg-subtle",
                    )}
                  >
                    {l[k]}
                  </td>
                ))}
                <td className="px-3 py-2">
                  <ProgressBar
                    max={l.planned}
                    segments={[
                      {
                        value: Math.min(l.published, l.planned),
                        className: "bg-status-published",
                        label: "Published",
                      },
                      { value: l.approved, className: "bg-status-approved", label: "Approved" },
                      { value: l.inReview, className: "bg-status-review", label: "In review" },
                    ]}
                    label={`${l.label} progress`}
                  />
                </td>
                <td className="px-3 py-2">
                  <TrackBadge status={l.status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
