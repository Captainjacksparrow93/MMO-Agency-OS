"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

function useSetParam() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("task"); // close any open side panel when filters change
    const qs = next.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  return { set, pending, params };
}

export function UrlSelect({
  name,
  label,
  options,
  className,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  className?: string;
}) {
  const { set, params } = useSetParam();
  const value = params.get(name) ?? "";
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={(e) => set({ [name]: e.target.value || null })}
      wrapperClassName={cn("min-w-0", className)}
      className={cn("h-9 text-xs", value && "border-accent/50 text-fg")}
    >
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

export function UrlToggle({ name, label }: { name: string; label: string }) {
  const { set, params } = useSetParam();
  const on = params.get(name) === "1";
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => set({ [name]: on ? null : "1" })}
      className={cn(
        "h-9 shrink-0 rounded-lg border px-3 text-xs font-medium transition-colors",
        on
          ? "border-accent/50 bg-accent/10 text-fg"
          : "border-border text-fg-muted hover:bg-surface-hover hover:text-fg",
      )}
    >
      {label}
    </button>
  );
}

export function UrlSearch({ name = "q", placeholder }: { name?: string; placeholder: string }) {
  const { set, params } = useSetParam();
  const current = params.get(name) ?? "";
  const [value, setValue] = useState(current);
  useEffect(() => {
    if (value === current) return;
    const t = setTimeout(() => set({ [name]: value.trim() || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <label className="relative block min-w-0 flex-1 sm:max-w-64">
      <Search
        className="text-fg-subtle pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
        aria-hidden
      />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="border-border bg-bg-elevated/70 text-fg placeholder:text-fg-subtle focus:border-accent/60 h-9 w-full rounded-lg border pr-3 pl-8 text-xs outline-none"
      />
    </label>
  );
}

export function UrlDateRange() {
  const { set, params } = useSetParam();
  const cls =
    "border-border bg-bg-elevated/70 text-fg h-9 rounded-lg border px-2 text-xs outline-none focus:border-accent/60";
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="date"
        aria-label="From"
        className={cls}
        value={params.get("from") ?? ""}
        onChange={(e) => set({ from: e.target.value || null })}
      />
      <span className="text-fg-subtle text-xs">→</span>
      <input
        type="date"
        aria-label="To"
        className={cls}
        value={params.get("to") ?? ""}
        onChange={(e) => set({ to: e.target.value || null })}
      />
    </div>
  );
}

export function ClearFilters({ keep = ["tab", "view"] }: { keep?: string[] }) {
  const { set, params } = useSetParam();
  const active = [...params.keys()].filter((k) => !keep.includes(k) && k !== "task");
  if (!active.length) return null;
  return (
    <button
      type="button"
      onClick={() => set(Object.fromEntries(active.map((k) => [k, null])))}
      className="text-fg-muted hover:text-fg inline-flex h-9 items-center gap-1 px-2 text-xs"
    >
      <X className="size-3.5" /> Clear
    </button>
  );
}
