import {
  CheckCheck,
  CircleCheck,
  CircleDashed,
  CirclePause,
  CalendarClock,
  Eye,
  Loader,
  Radio,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";
import type { TaskStatus } from "@/generated/prisma/enums";
import { STATUS_META } from "@/server/domain/task/status";
import { cn } from "@/lib/utils";

const ICONS: Record<TaskStatus, LucideIcon> = {
  TODO: CircleDashed,
  IN_PROGRESS: Loader,
  IN_REVIEW: Eye,
  REVISION: RotateCcw,
  ON_HOLD: CirclePause,
  APPROVED: CircleCheck,
  SCHEDULED: CalendarClock,
  PUBLISHED: Radio,
  COMPLETED: CheckCheck,
};

/** Tailwind needs literal class names, so map statuses to them explicitly. */
export const STATUS_CLASSES: Record<
  TaskStatus,
  { text: string; bg: string; border: string; dot: string }
> = {
  TODO: {
    text: "text-status-todo",
    bg: "bg-status-todo/12",
    border: "border-status-todo/30",
    dot: "bg-status-todo",
  },
  IN_PROGRESS: {
    text: "text-status-progress",
    bg: "bg-status-progress/12",
    border: "border-status-progress/30",
    dot: "bg-status-progress",
  },
  IN_REVIEW: {
    text: "text-status-review",
    bg: "bg-status-review/12",
    border: "border-status-review/30",
    dot: "bg-status-review",
  },
  REVISION: {
    text: "text-status-revision",
    bg: "bg-status-revision/12",
    border: "border-status-revision/30",
    dot: "bg-status-revision",
  },
  ON_HOLD: {
    text: "text-status-hold",
    bg: "bg-status-hold/12",
    border: "border-status-hold/30",
    dot: "bg-status-hold",
  },
  APPROVED: {
    text: "text-status-approved",
    bg: "bg-status-approved/12",
    border: "border-status-approved/30",
    dot: "bg-status-approved",
  },
  SCHEDULED: {
    text: "text-status-scheduled",
    bg: "bg-status-scheduled/12",
    border: "border-status-scheduled/30",
    dot: "bg-status-scheduled",
  },
  PUBLISHED: {
    text: "text-status-published",
    bg: "bg-status-published/12",
    border: "border-status-published/30",
    dot: "bg-status-published",
  },
  COMPLETED: {
    text: "text-status-completed",
    bg: "bg-status-completed/12",
    border: "border-status-completed/30",
    dot: "bg-status-completed",
  },
};

/**
 * Status is never colour-only: icon + label + colour (PLAN §10 accessibility).
 */
export function StatusPill({
  status,
  detail,
  size = "md",
  className,
}: {
  status: TaskStatus;
  /** e.g. "Internal" / "Client" for IN_REVIEW and REVISION */
  detail?: string | null;
  size?: "sm" | "md";
  className?: string;
}) {
  const Icon = ICONS[status];
  const c = STATUS_CLASSES[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap",
        "shadow-[0_0_14px_-4px_currentColor]",
        c.text,
        c.bg,
        c.border,
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        className,
      )}
    >
      <Icon aria-hidden className={size === "sm" ? "size-3" : "size-3.5"} />
      {STATUS_META[status].label}
      {detail ? <span className="opacity-75">· {detail}</span> : null}
    </span>
  );
}
