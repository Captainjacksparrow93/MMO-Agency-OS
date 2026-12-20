import type { TaskStatus } from "@/generated/prisma/enums";

/** Status metadata (PLAN §3.3). Colours are design-token names, see globals.css. */
export const TASK_STATUSES: readonly TaskStatus[] = [
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "REVISION",
  "ON_HOLD",
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
  "COMPLETED",
] as const;

export const STATUS_META: Record<
  TaskStatus,
  { label: string; token: string; description: string }
> = {
  TODO: { label: "To do", token: "todo", description: "Created, not started" },
  IN_PROGRESS: { label: "In progress", token: "progress", description: "Being worked on" },
  IN_REVIEW: {
    label: "In review",
    token: "review",
    description: "Submitted for internal or client review",
  },
  REVISION: { label: "Revision", token: "revision", description: "Changes requested" },
  ON_HOLD: { label: "On hold", token: "hold", description: "Blocked — reason required" },
  APPROVED: { label: "Approved", token: "approved", description: "Client approved" },
  SCHEDULED: { label: "Scheduled", token: "scheduled", description: "Scheduled on platform" },
  PUBLISHED: { label: "Published", token: "published", description: "Live — post URL recorded" },
  COMPLETED: { label: "Completed", token: "completed", description: "Fully closed" },
};

/** Statuses where work is still open (used by overdue / spillover detection). */
export const OPEN_STATUSES: readonly TaskStatus[] = [
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "REVISION",
  "ON_HOLD",
  "APPROVED",
  "SCHEDULED",
];
