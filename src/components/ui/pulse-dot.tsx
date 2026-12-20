import { cn } from "@/lib/utils";

/** Live / overdue indicator. Animation is disabled under prefers-reduced-motion. */
export function PulseDot({ className, label }: { className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span aria-hidden className="animate-pulse-dot size-2 rounded-full bg-current" />
      {label && <span className="text-xs">{label}</span>}
    </span>
  );
}
