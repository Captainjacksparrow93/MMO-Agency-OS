"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, CheckCheck } from "lucide-react";
import { markReadAction, notificationsAction } from "@/app/(app)/automation/actions";
import { cn } from "@/lib/utils";

type N = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: Date | null;
  createdAt: Date;
};

const ago = (d: Date) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

/** Header bell: unread count, dropdown, mark read. Refreshes every minute and on open. */
export function NotificationBell({ initialUnread }: { initialUnread: number }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<N[] | null>(null);
  const [, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  const load = () =>
    start(async () => {
      const r = await notificationsAction();
      if (r.ok) {
        setItems(r.data.items);
        setUnread(r.data.unread);
      }
    });

  useEffect(() => {
    const t = setInterval(load, 60_000);
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => {
      clearInterval(t);
      document.removeEventListener("mousedown", onDoc);
    };
  }, []);

  const markAll = () =>
    start(async () => {
      await markReadAction("all");
      setUnread(0);
      setItems((xs) => xs?.map((x) => ({ ...x, readAt: x.readAt ?? new Date() })) ?? null);
    });

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
        data-testid="bell"
        onClick={() => {
          setOpen((o) => !o);
          if (!open) load();
        }}
        className="text-fg-muted hover:text-fg hover:bg-surface-hover relative rounded-lg p-2"
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span
            className="bg-danger absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9px] font-semibold text-white"
            data-testid="bell-count"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            className="glass bg-bg-elevated fixed inset-x-2 top-16 z-50 overflow-hidden rounded-xl shadow-2xl sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-[22rem]"
            data-testid="notifications"
          >
            <div className="border-border flex items-center justify-between border-b px-4 py-2.5">
              <p className="text-sm font-semibold">Notifications</p>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={markAll}
                  className="text-accent inline-flex items-center gap-1 text-xs hover:underline"
                >
                  <CheckCheck className="size-3.5" /> Mark all read
                </button>
              )}
            </div>
            <ul className="max-h-[60vh] overflow-y-auto">
              {items === null && (
                <li className="text-fg-subtle px-4 py-6 text-center text-sm">Loading…</li>
              )}
              {items?.length === 0 && (
                <li className="text-fg-subtle px-4 py-6 text-center text-sm">
                  You&apos;re all caught up.
                </li>
              )}
              {items?.map((n) => (
                <li key={n.id} className="border-border border-b last:border-0">
                  <Link
                    href={n.href ?? "#"}
                    onClick={() => {
                      setOpen(false);
                      if (!n.readAt)
                        start(async () => {
                          await markReadAction([n.id]);
                          setUnread((u) => Math.max(0, u - 1));
                        });
                    }}
                    className={cn(
                      "hover:bg-surface-hover flex gap-3 px-4 py-2.5",
                      !n.readAt && "bg-accent/[0.06]",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-1.5 size-1.5 shrink-0 rounded-full",
                        n.readAt ? "bg-transparent" : "bg-accent",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">{n.title}</span>
                      {n.body && (
                        <span className="text-fg-subtle line-clamp-2 block text-xs whitespace-pre-line">
                          {n.body}
                        </span>
                      )}
                    </span>
                    <span className="text-fg-subtle shrink-0 font-mono text-[10px]">
                      {ago(n.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="border-border border-t px-4 py-2 text-right">
              <Link
                href="/account#notifications"
                onClick={() => setOpen(false)}
                className="text-fg-muted hover:text-fg text-xs"
              >
                Notification settings
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
