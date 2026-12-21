import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Native select styled like Input (works at 375px and with keyboards). */
export function Select({
  className,
  wrapperClassName,
  ...props
}: React.ComponentProps<"select"> & { wrapperClassName?: string }) {
  return (
    <span className={cn("relative block", wrapperClassName)}>
      <select
        className={cn(
          "border-border bg-bg-elevated/70 text-fg focus:border-accent/60 aria-[invalid=true]:border-danger/60 h-10 w-full appearance-none rounded-lg border pr-8 pl-3 text-sm transition-[border-color,box-shadow] outline-none focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent-from)_22%,transparent)] disabled:opacity-50",
          className,
        )}
        {...props}
      />
      <ChevronDown
        aria-hidden
        className="text-fg-subtle pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2"
      />
    </span>
  );
}
