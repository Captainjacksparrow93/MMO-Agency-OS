"use client";

import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export type ProgressSegment = { value: number; className: string; label: string };

/**
 * Animated progress bar. Pass `value`/`max` for a single bar, or `segments`
 * for a stacked bar (e.g. published / approved / in review on a deliverable line).
 */
export function ProgressBar({
  value = 0,
  max = 100,
  segments,
  className,
  label,
}: {
  value?: number;
  max?: number;
  segments?: ProgressSegment[];
  className?: string;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const segs = segments ?? [{ value, className: "bg-accent-gradient", label: label ?? "Progress" }];
  const total = Math.max(max, 1);
  const pct = Math.round((segs.reduce((s, x) => s + x.value, 0) / total) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label ?? "Progress"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(pct, 100)}
      className={cn(
        "bg-surface-strong ring-border flex h-2 w-full overflow-hidden rounded-full ring-1",
        className,
      )}
    >
      {segs.map((s, i) => (
        <motion.div
          key={s.label + i}
          title={`${s.label}: ${s.value}`}
          className={cn("h-full first:rounded-l-full last:rounded-r-full", s.className)}
          initial={reduce ? false : { width: 0 }}
          animate={{ width: `${Math.min((s.value / total) * 100, 100)}%` }}
          transition={{ duration: 0.6, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
    </div>
  );
}
