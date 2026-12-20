import { cn } from "@/lib/utils";

const field =
  "w-full rounded-lg border border-border bg-bg-elevated/70 px-3 text-sm text-fg placeholder:text-fg-subtle transition-[border-color,box-shadow] outline-none focus:border-accent/60 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent-from)_22%,transparent)] disabled:opacity-50 aria-[invalid=true]:border-danger/60";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(field, "h-10", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(field, "min-h-24 py-2", className)} {...props} />;
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label className={cn("text-fg-muted mb-1.5 block text-xs font-medium", className)} {...props} />
  );
}

export function FieldError({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <p className="text-danger mt-1 text-xs">{children}</p>;
}
