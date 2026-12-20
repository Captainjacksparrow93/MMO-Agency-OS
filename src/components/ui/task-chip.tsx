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
  assignee?: AvatarUser | null;
};

/** Compact task row used in person cards, calendar and lists. */
export function TaskChip({ task, className }: { task: TaskChipData; className?: string }) {
  const c = STATUS_CLASSES[task.status];
  return (
    <div
      className={cn(
        "group border-border bg-surface-strong/70 hover:border-border-strong hover:bg-surface-hover relative flex items-center gap-3 overflow-hidden rounded-lg border py-2 pr-3 pl-4 transition-colors",
        className,
      )}
      style={task.assignee ? { boxShadow: `inset 3px 0 0 0 ${task.assignee.colour}` } : undefined}
    >
      <span
        aria-hidden
        className={cn("size-1.5 shrink-0 rounded-full", c.dot, task.overdue && "animate-pulse-dot")}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <TaskCode code={task.code} />
          {task.kind === "ADHOC" && (
            <span className="bg-status-review/15 text-status-review inline-flex items-center gap-0.5 rounded px-1 text-[10px] font-semibold">
              <Zap className="size-2.5" aria-hidden /> AD-HOC
            </span>
          )}
          {task.spilled && (
            <span
              className="text-warning inline-flex items-center gap-0.5 text-[10px]"
              title="Spilled over"
            >
              <CornerDownRight className="size-2.5" aria-hidden /> spilled
            </span>
          )}
          {task.priority === "URGENT" && (
            <span className="text-danger text-[10px] font-semibold">URGENT</span>
          )}
        </div>
        <p className="text-fg truncate text-[13px]">{task.title}</p>
      </div>
      {task.platform && (
        <span
          className="text-fg-subtle hidden sm:inline-flex"
          title={PLATFORM_LABELS[task.platform]}
        >
          <PlatformIcon platform={task.platform} />
        </span>
      )}
      {task.dueLabel && (
        <span
          className={cn(
            "tabular hidden font-mono text-[11px] sm:inline",
            task.overdue ? "text-danger" : "text-fg-subtle",
          )}
        >
          {task.dueLabel}
        </span>
      )}
      <StatusPill status={task.status} size="sm" className="hidden md:inline-flex" />
      {task.assignee && <Avatar user={task.assignee} size="xs" />}
    </div>
  );
}
