import Link from "next/link";
import { cn } from "@/lib/utils";

/** URL-driven tabs (server-rendered; state lives in the query string). */
export function LinkTabs({
  items,
  active,
  className,
  size = "md",
}: {
  items: { id: string; label: React.ReactNode; href: string; badge?: number }[];
  active: string;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <nav
      className={cn(
        "border-border bg-surface/60 flex max-w-full [scrollbar-width:none] gap-1 overflow-x-auto rounded-xl border p-1",
        className,
      )}
    >
      {items.map((t) => {
        const on = t.id === active;
        return (
          <Link
            key={t.id}
            href={t.href}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors",
              size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
              on
                ? "bg-accent/12 text-fg ring-accent/30 ring-1"
                : "text-fg-muted hover:bg-surface-hover hover:text-fg",
            )}
          >
            {t.label}
            {t.badge !== undefined && (
              <span className="tabular bg-surface-strong text-fg-subtle rounded px-1 font-mono text-[10px]">
                {t.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
