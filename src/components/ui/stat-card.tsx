import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { CountUp } from "./count-up";

export { CountUp };

/** Dashboard count card (server component). With `href` it links to the filtered list. */
export function StatCard({
  label,
  value,
  icon: Icon,
  toneClass = "text-accent",
  hint,
  href,
  className,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  toneClass?: string;
  hint?: string;
  href?: string;
  className?: string;
}) {
  const card = (
    <div
      className={cn(
        "glass group hover:border-border-strong relative overflow-hidden rounded-[var(--radius-card)] p-4 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-glow)]",
        className,
      )}
    >
      <div
        aria-hidden
        className="bg-accent-gradient pointer-events-none absolute -top-10 -right-10 size-28 rounded-full opacity-[0.07] blur-2xl transition-opacity group-hover:opacity-20"
      />
      <div className="flex items-center justify-between">
        <span className="text-fg-muted text-xs font-medium">{label}</span>
        <span
          className={cn(
            "bg-surface-strong ring-border rounded-md p-1.5 ring-1 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6",
            toneClass,
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <CountUp value={value} className="text-fg mt-3 block text-3xl font-semibold" />
      {hint && <p className="text-fg-subtle mt-1 text-[11px]">{hint}</p>}
    </div>
  );
  return href ? (
    <Link
      href={href}
      className="block rounded-[var(--radius-card)]"
      aria-label={`${label}: ${value}`}
    >
      {card}
    </Link>
  ) : (
    card
  );
}
