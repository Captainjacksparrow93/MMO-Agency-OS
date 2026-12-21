"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";

/** Slide-in panel for task detail; closing returns to the list URL without ?task=. */
export function SidePanel({
  closeHref,
  label,
  children,
}: {
  closeHref: string;
  label: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const close = () => router.push(closeHref, { scroll: false });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog][aria-modal=true]")) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeHref]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <motion.div
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={close}
      />
      <motion.aside
        role="complementary"
        aria-label={label}
        className="border-border bg-bg-elevated relative h-full w-full max-w-2xl overflow-y-auto border-l p-5 shadow-2xl sm:p-6"
        initial={reduce ? { opacity: 0 } : { x: 48, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close task"
          className="text-fg-muted hover:bg-surface-hover hover:text-fg absolute top-4 right-4 z-10 rounded-md p-1.5"
        >
          <X className="size-4" />
        </button>
        {children}
      </motion.aside>
    </div>
  );
}
