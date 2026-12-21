"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Building2,
  CornerDownLeft,
  Hash,
  Keyboard,
  Plus,
  Search,
  User,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { searchAction } from "@/app/(app)/insight/actions";
import { cn } from "@/lib/utils";
import { NAV } from "./nav";

type Item = {
  id: string;
  label: string;
  hint?: string;
  href: string;
  icon: LucideIcon;
  group: string;
};

const OPEN_EVENT = "monk:open-palette";

/** G-then-key shortcuts (PLAN §10). */
const GOTO: Record<string, string> = {
  h: "/",
  t: "/tasks",
  c: "/clients",
  k: "/calendar",
  l: "/deliverables",
  d: "/desk",
  s: "/sops",
  m: "/team",
  r: "/reports",
  e: "/health",
};

const isTyping = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  return (
    !!t &&
    (t.tagName === "INPUT" ||
      t.tagName === "TEXTAREA" ||
      t.tagName === "SELECT" ||
      t.isContentEditable)
  );
};

export function PaletteTrigger() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className="border-border text-fg-subtle hover:text-fg hover:bg-surface-hover hidden h-9 w-64 items-center gap-2 rounded-lg border px-3 text-xs sm:flex"
      data-testid="palette-trigger"
    >
      <Search className="size-3.5" /> Search or jump to…
      <kbd className="border-border ml-auto rounded border px-1.5 font-mono text-[10px]">⌘K</kbd>
    </button>
  );
}

export function CommandPalette({
  allowed,
  canCreateTask,
  canCreateClient,
}: {
  allowed: string[];
  canCreateTask: boolean;
  canCreateClient: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const gPressed = useRef<number>(0);
  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const close = useCallback(() => {
    // Release the keyboard now, not after the exit animation.
    inputRef.current?.blur();
    openRef.current = false;
    setOpen(false);
    setQ("");
    setFound([]);
    setLoading(false);
  }, []);
  const go = useCallback(
    (href: string) => {
      close();
      setHelp(false);
      router.push(href);
    },
    [router, close],
  );

  const staticItems = useMemo<Item[]>(() => {
    const nav = NAV.filter((n) => allowed.includes(n.href) && !n.phase).map((n) => ({
      id: `nav:${n.href}`,
      label: n.label,
      href: n.href,
      icon: n.icon,
      group: "Go to",
    }));
    const actions: Item[] = [];
    if (canCreateTask) {
      actions.push({
        id: "new:tasks",
        label: "New tasks",
        hint: "N",
        href: "/tasks/new",
        icon: Plus,
        group: "Create",
      });
      actions.push({
        id: "new:adhoc",
        label: "New ad-hoc task",
        href: "/tasks/new/adhoc",
        icon: Zap,
        group: "Create",
      });
    }
    if (canCreateClient)
      actions.push({
        id: "new:client",
        label: "New client",
        href: "/clients/new",
        icon: Building2,
        group: "Create",
      });
    return [...actions, ...nav];
  }, [allowed, canCreateTask, canCreateClient]);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const st = needle
      ? staticItems.filter((i) => i.label.toLowerCase().includes(needle))
      : staticItems;
    return [...found, ...st];
  }, [q, staticItems, found]);

  // Global shortcuts.
  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (openRef.current) close();
        else setOpen(true);
        return;
      }
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        isTyping(e.target) ||
        openRef.current ||
        // Other dialogs own the keyboard; the palette's own exit animation doesn't count.
        document.querySelector("[role=dialog][aria-modal=true]:not([data-palette])")
      )
        return;
      if (e.key === "/") {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "?") {
        setHelp(true);
      } else if (e.key.toLowerCase() === "n" && canCreateTask) {
        go("/tasks/new");
      } else if (e.key.toLowerCase() === "g") {
        gPressed.current = Date.now();
      } else if (Date.now() - gPressed.current < 1200 && GOTO[e.key.toLowerCase()]) {
        gPressed.current = 0;
        const href = GOTO[e.key.toLowerCase()]!;
        if (href === "/" || allowed.includes(href)) go(href);
      }
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, [allowed, canCreateTask, go, close]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 20);
  }, [open]);

  const onQuery = (v: string) => {
    setQ(v);
    setActive(0);
    if (v.trim().length < 2) setFound([]);
    else setLoading(true);
  };

  // Debounced server search.
  useEffect(() => {
    const needle = q.trim();
    if (needle.length < 2) return;
    const t = setTimeout(async () => {
      const res = await searchAction(needle);
      setLoading(false);
      if (!res.ok) return;
      const r = res.data;
      setFound([
        ...r.tasks.map((x) => ({
          id: `task:${x.code}`,
          label: x.title,
          hint: x.code,
          href: `/tasks/${x.code}`,
          icon: Hash,
          group: "Tasks",
        })),
        ...r.clients.map((x) => ({
          id: `client:${x.code}`,
          label: x.name,
          hint: x.code,
          href: `/clients/${x.code}`,
          icon: Building2,
          group: "Clients",
        })),
        ...r.people.map((x) => ({
          id: `user:${x.id}`,
          label: x.name,
          hint: x.title ?? undefined,
          href: `/tasks?assignee=${x.id}&tab=all&status=OPEN`,
          icon: User,
          group: "People",
        })),
      ]);
    }, 180);
    return () => clearTimeout(t);
  }, [q]);

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const it = items[active];
      if (it) go(it.href);
      else if (/^[A-Z]{3}-\d{4}-[A-Z]{2}-\d{2,}$/i.test(q.trim()))
        go(`/tasks/${q.trim().toUpperCase()}`);
    } else if (e.key === "Escape") close();
  };

  let lastGroup = "";
  return (
    <>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[65] flex items-start justify-center p-4 pt-[12vh]">
            <motion.div
              className="absolute inset-0 bg-black/55 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={close}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Command palette"
              data-testid="command-palette"
              data-palette
              className="glass bg-bg-elevated relative w-full max-w-xl overflow-hidden rounded-2xl shadow-2xl"
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.15 }}
            >
              <div className="border-border flex items-center gap-2 border-b px-4">
                <Search className="text-fg-subtle size-4" />
                <input
                  ref={inputRef}
                  autoFocus
                  value={q}
                  onChange={(e) => onQuery(e.target.value)}
                  onKeyDown={onInputKey}
                  placeholder="Task code, title, client, person or page…"
                  className="text-fg placeholder:text-fg-subtle h-12 flex-1 bg-transparent text-sm outline-none"
                  aria-label="Search"
                />
                {loading && <span className="text-fg-subtle text-[11px]">searching…</span>}
              </div>
              <ul className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
                {items.length === 0 && (
                  <li className="text-fg-subtle px-3 py-6 text-center text-sm">No matches.</li>
                )}
                {items.map((it, i) => {
                  const header = it.group !== lastGroup ? it.group : null;
                  lastGroup = it.group;
                  const Icon = it.icon;
                  return (
                    <li key={it.id}>
                      {header && (
                        <p className="text-fg-subtle px-3 pt-2 pb-1 text-[10px] font-semibold tracking-wide uppercase">
                          {header}
                        </p>
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={i === active}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => go(it.href)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm",
                          i === active ? "bg-accent/12 text-fg" : "text-fg-muted",
                        )}
                      >
                        <Icon className="size-4 shrink-0" />
                        <span className="flex-1 truncate">{it.label}</span>
                        {it.hint && (
                          <span className="text-fg-subtle font-mono text-[11px]">{it.hint}</span>
                        )}
                        {i === active && <CornerDownLeft className="text-fg-subtle size-3.5" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="border-border text-fg-subtle flex items-center gap-3 border-t px-4 py-2 text-[11px]">
                <span>↑↓ to move · ↵ to open · esc to close</span>
                <button
                  type="button"
                  className="hover:text-fg ml-auto inline-flex items-center gap-1"
                  onClick={() => {
                    close();
                    setHelp(true);
                  }}
                >
                  <Keyboard className="size-3.5" /> Shortcuts
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {help && (
          <div
            className="fixed inset-0 z-[65] flex items-center justify-center p-4"
            onClick={() => setHelp(false)}
          >
            <motion.div
              className="absolute inset-0 bg-black/55"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Keyboard shortcuts"
              data-testid="shortcuts-help"
              data-palette
              className="glass bg-bg-elevated relative w-full max-w-sm rounded-2xl p-5 shadow-2xl"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.key === "Escape" && setHelp(false)}
            >
              <h2 className="mb-3 text-base font-semibold">Keyboard shortcuts</h2>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {[
                  ["⌘K / Ctrl K", "Command palette"],
                  ["/", "Search"],
                  ...(canCreateTask ? [["N", "New tasks"]] : []),
                  ["G then H", "Command Center"],
                  ["G then T", "Tasks"],
                  ["G then C", "Clients"],
                  ["G then K", "Calendar"],
                  ["G then L", "Deliverables"],
                  ["G then D", "PM Desk"],
                  ["G then S", "SOPs"],
                  ["G then M", "Team"],
                  ["G then R", "Reports"],
                  ["G then E", "Client Health"],
                  ["?", "This help"],
                ].map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt>
                      <kbd className="border-border bg-surface-strong rounded border px-1.5 py-0.5 font-mono text-[11px]">
                        {k}
                      </kbd>
                    </dt>
                    <dd className="text-fg-muted">{v}</dd>
                  </div>
                ))}
              </dl>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
