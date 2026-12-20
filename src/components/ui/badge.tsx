import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none [&_svg]:size-3",
  {
    variants: {
      tone: {
        neutral: "border-border bg-surface-strong text-fg-muted",
        accent: "border-accent/30 bg-accent/10 text-accent",
        success: "border-success/30 bg-success/10 text-success",
        warning: "border-warning/30 bg-warning/10 text-warning",
        danger: "border-danger/30 bg-danger/10 text-danger",
        violet: "border-status-review/30 bg-status-review/10 text-status-review",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

/** Monospace task code, shown everywhere a task is referenced. */
export function TaskCode({ code, className }: { code: string; className?: string }) {
  return (
    <span
      className={cn("text-fg-muted tabular font-mono text-[11px] tracking-tight", className)}
      title={code}
    >
      {code}
    </span>
  );
}
