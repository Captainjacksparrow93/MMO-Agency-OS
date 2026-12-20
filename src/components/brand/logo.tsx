import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <defs>
        <linearGradient id="monk-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent-from)" />
          <stop offset="1" stopColor="var(--accent-to)" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5l11.7 6.75v13.5L16 29.5 4.3 22.75V9.25z"
        fill="none"
        stroke="url(#monk-g)"
        strokeWidth="2"
      />
      <path
        d="M10 21V11.5l6 5 6-5V21"
        fill="none"
        stroke="url(#monk-g)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="leading-tight">
        <span className="text-fg block text-[15px] font-semibold tracking-tight">
          Monk <span className="text-accent-gradient">OS</span>
        </span>
        <span className="text-fg-subtle block font-mono text-[10px] tracking-wider uppercase">
          Monk Media One
        </span>
      </span>
    </span>
  );
}
