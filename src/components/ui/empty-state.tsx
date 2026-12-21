import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-border text-fg-muted flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center",
        className,
      )}
    >
      <Icon className="text-fg-subtle size-6" aria-hidden />
      <p className="text-fg text-sm font-medium">{title}</p>
      {children && <div className="text-xs">{children}</div>}
    </div>
  );
}
