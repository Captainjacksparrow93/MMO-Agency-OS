"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ExternalLink, ShieldAlert, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One SOP / Client Instruction checklist row. Client Instructions are visually
 * distinct (amber-violet panel) so they can't be missed (PLAN §4.2, §8.6).
 */
export function ChecklistItem({
  text,
  checked,
  onToggle,
  kind = "STANDARD",
  required = true,
  helpUrl,
  meta,
  disabled,
  failed,
  skippedReason,
  onSkip,
}: {
  text: string;
  checked: boolean;
  onToggle?: (next: boolean) => void;
  kind?: "STANDARD" | "CLIENT";
  required?: boolean;
  helpUrl?: string | null;
  /** e.g. "Ayush · 05 Jan, 03:30 pm" */
  meta?: string | null;
  disabled?: boolean;
  /** Failed in last internal review */
  failed?: boolean;
  /** Optional item skipped with this reason */
  skippedReason?: string | null;
  /** Offer a "Skip" action (optional items only) */
  onSkip?: () => void;
}) {
  const reduce = useReducedMotion();
  const isClient = kind === "CLIENT";
  return (
    <label
      className={cn(
        "group flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors",
        isClient
          ? "border-warning/25 bg-warning/[0.06] hover:bg-warning/10"
          : "border-border bg-surface-strong/60 hover:bg-surface-hover",
        failed && "border-danger/40 bg-danger/[0.07]",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onToggle?.(e.target.checked)}
      />
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-all duration-200",
          "peer-focus-visible:ring-ring peer-focus-visible:ring-2",
          checked
            ? "bg-accent-gradient border-transparent shadow-[0_0_12px_-2px_var(--accent-from)]"
            : "border-border-strong bg-bg",
        )}
      >
        <svg viewBox="0 0 16 16" className="size-3.5" fill="none">
          <motion.path
            d="M3.5 8.5l3 3 6-7"
            stroke="var(--accent-fg)"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
            transition={{ duration: reduce ? 0 : 0.25, ease: "easeOut" }}
          />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block text-sm leading-snug",
            checked
              ? "text-fg-muted decoration-fg-subtle/60 line-through"
              : skippedReason
                ? "text-fg-subtle"
                : "text-fg",
          )}
        >
          {text}
          {!required && <span className="text-fg-subtle ml-1.5 text-[11px]">(optional)</span>}
        </span>
        <span className="text-fg-subtle mt-1 flex flex-wrap items-center gap-2 text-[11px]">
          {isClient ? (
            <span className="text-warning inline-flex items-center gap-1">
              <ShieldAlert className="size-3" aria-hidden /> Client instruction
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <ListChecks className="size-3" aria-hidden /> SOP
            </span>
          )}
          {failed && <span className="text-danger">Failed in review</span>}
          {skippedReason && !checked && (
            <span className="text-fg-muted italic">Skipped: {skippedReason}</span>
          )}
          {onSkip && !checked && !skippedReason && !required && !disabled && (
            <button
              type="button"
              className="text-fg-muted hover:text-fg underline-offset-2 hover:underline"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSkip();
              }}
            >
              Skip
            </button>
          )}
          {meta && <span className="font-mono">{meta}</span>}
          {helpUrl && (
            <a
              href={helpUrl}
              target="_blank"
              rel="noreferrer"
              className="text-accent inline-flex items-center gap-0.5 hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              See example <ExternalLink className="size-3" aria-hidden />
            </a>
          )}
        </span>
      </span>
    </label>
  );
}
