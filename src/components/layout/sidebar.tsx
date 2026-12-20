"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";
import { NAV } from "./nav";

export function SidebarNav({
  allowed,
  onNavigate,
}: {
  allowed: string[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const items = NAV.filter((n) => allowed.includes(n.href));
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const disabled = item.phase !== undefined;
        const Icon = item.icon;
        const content = (
          <>
            {active && (
              <motion.span
                layoutId="nav-active"
                className="border-accent/25 bg-accent/10 absolute inset-0 rounded-lg border"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <Icon
              className={cn(
                "relative size-4 transition-transform group-hover:scale-110",
                active ? "text-accent" : "",
              )}
              aria-hidden
            />
            <span className="relative flex-1">{item.label}</span>
            {disabled && (
              <span className="border-border text-fg-subtle relative rounded border px-1 font-mono text-[9px]">
                P{item.phase}
              </span>
            )}
          </>
        );
        const cls = cn(
          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
          active ? "text-fg" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
          disabled && "pointer-events-none opacity-50",
        );
        return disabled ? (
          <span
            key={item.href}
            className={cls}
            aria-disabled
            title={`Ships in Phase ${item.phase}`}
          >
            {content}
          </span>
        ) : (
          <Link
            key={item.href}
            href={item.href}
            className={cls}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
          >
            {content}
          </Link>
        );
      })}
    </nav>
  );
}

export function SidebarBrand() {
  return (
    <Link href="/" className="px-2">
      <Logo />
    </Link>
  );
}
