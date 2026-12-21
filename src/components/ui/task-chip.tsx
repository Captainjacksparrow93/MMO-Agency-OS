import { CornerDownRight, Zap } from "lucide-react";
import type { Platform, Priority, TaskStatus } from "@/generated/prisma/enums";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { cn } from "@/lib/utils";
import { Avatar, type AvatarUser } from "./avatar";
import { TaskCode } from "./badge";
import { PlatformIcon } from "./platform-icon";
import { STATUS_CLASSES, StatusPill } from "./status-pill";

export type TaskChipData = {
  code: string;
  title: string;
  status: TaskStatus;
  platform?: Platform | null;
  priority?: Priority;
  kind?: "REGULAR" | "ADHOC";
  dueLabel?: string;
  overdue?: boolean;
  spilled?: boolean;
  /** Tooltip for the spilled badge: reason + original date. */
  spillTitle?: string;
  assignee?: AvatarUser | null;
};

/**
 * Compact task row used in person cards, Kanban, calendar and lists.
 * Two lines so it stays readable in narrow (~320px) columns: meta on top,
 * the title gets the full width underneath.
 */
export function TaskChip({ task, className }: { task: TaskChipData; className?: string }) {
  const c = STATUS_CLASSES[task.status];
  return (
    <div
      className={cn(
        "group border-border bg-surface-strong/70 hover:border-border-strong hover:bg-surface-hover relative overflow-hidden rounded-lg border py-2 pr-2.5 pl-3.5 transition-colors",
        className,
      )}
      style={task.assignee ? { boxShadow: `inset 3px 0 0 0 ${task.assignee.colour}` } : undefined}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            c.dot,
            task.overdue && "animate-pulse-dot",
          )}
        />
        <TaskCode code={task.code} className="shrink-0 whitespace-nowrap" />
        {task.kind === "ADHOC" && (
          <span className="bg-status-review/15 text-status-review inline-flex shrink-0 items-center gap-0.5 rounded px-1 text-[10px] font-semibold whitespace-nowrap">
            <Zap className="size-2.5" aria-hidden /> AD-HOC
          </span>
        )}
        {task.spilled && (
          <span
            className="text-warning inline-flex shrink-0 items-center gap-0.5 text-[10px]"
            title={task.spillTitle ?? "Spilled over"}
          >
            <CornerDownRight className="size-2.5" aria-hidden /> spilled
          </span>
        )}
        {task.priority === "URGENT" && (
          <span className="text-danger shrink-0 text-[10px] font-semibold">URGENT</span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {task.dueLabel && (
            <span
              className={cn(
                "tabular font-mono text-[11px] whitespace-nowrap",
                task.overdue ? "text-danger" : "text-fg-subtle",
              )}
            >
              {task.dueLabel}
            </span>
          )}
          <StatusPill status={task.status} size="sm" />
        </span>
      </div>
      <div className="mt-1 flex min-w-0 items-center gap-2 pl-3.5">
        {task.platform && (
          <span className="text-fg-subtle shrink-0" title={PLATFORM_LABELS[task.platform]}>
            <PlatformIcon platform={task.platform} />
          </span>
        )}
        <p className="text-fg min-w-0 flex-1 truncate text-[13px]">{task.title}</p>
        {task.assignee && <Avatar user={task.assignee} size="xs" />}
      </div>
    </div>
  );
}
