import { z } from "zod";
import { Platform, Priority, RequestChannel } from "@/generated/prisma/enums";
import { checkbox, dateKey, optionalDateKey, optionalText } from "./common";

const platform = z.preprocess((v) => (v === "" ? null : v), z.enum(Platform).nullable().optional());
const dueTime = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Use HH:mm")
    .optional(),
);

/** One row of the bulk New Task table (also the core of the ad-hoc form). */
export const TaskRowSchema = z.object({
  typeCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Pick a type"),
  platform,
  topic: optionalText(120),
  assigneeId: z.string().min(1, "Assign someone"),
  dueDate: dateKey,
  dueTime,
  publishDate: optionalDateKey,
  priority: z.enum(Priority),
  requiresPublishing: checkbox,
  brief: z.string().trim().min(3, "Write a short brief").max(4000),
  /** Set when the row was generated from the client's deliverable plan. */
  deliverableLineId: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.string().min(1).optional(),
  ),
});
export type TaskRowInput = z.infer<typeof TaskRowSchema>;

export const CreateTasksSchema = z.object({
  clientId: z.string().min(1, "Pick a client"),
  rows: z.array(z.unknown()).min(1, "Add at least one row").max(100, "Up to 100 rows at a time"),
  confirmWarnings: z.boolean().default(false),
});
export type CreateTasksInput = z.infer<typeof CreateTasksSchema>;

export const AdhocTaskSchema = TaskRowSchema.extend({
  clientId: z.string().min(1, "Pick a client"),
  requestedBy: z.string().trim().min(2, "Who asked for it?").max(120),
  requestChannel: z.enum(RequestChannel),
  isBillable: checkbox,
  estimatedHours: z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? undefined : Number(v)),
    z.number().min(0.25).max(500).optional(),
  ),
  adhocReason: z.string().trim().min(3, "Why is this outside the plan?").max(500),
  confirmWarnings: checkbox,
});
export type AdhocTaskInput = z.infer<typeof AdhocTaskSchema>;

export const UpdateTaskSchema = z.object({
  taskId: z.string().min(1),
  topic: optionalText(120),
  platform,
  priority: z.enum(Priority).optional(),
  dueDate: dateKey.optional(),
  dueTime,
  publishDate: optionalDateKey,
  requiresPublishing: z.boolean().optional(),
  brief: z.string().trim().min(3).max(4000).optional(),
  caption: optionalText(5000),
  hashtags: optionalText(2000),
});
export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;

export const TRANSITION_IDS = [
  "start",
  "submit",
  "resume_revision",
  "resubmit",
  "approve_internal",
  "send_to_client",
  "request_revision_internal",
  "request_revision_client",
  "approve_client",
  "schedule",
  "publish",
  "complete_unpublished",
  "complete",
  "hold",
  "release_hold",
] as const;

export const TransitionTaskSchema = z.object({
  taskId: z.string().min(1),
  transition: z.enum(TRANSITION_IDS),
  note: optionalText(2000),
  publishedUrl: optionalText(1000),
  /** datetime-local in IST */
  scheduledAt: optionalText(16),
  /** Checklist item ids that failed internal review ("__other__" = not on the checklist). */
  failedItemIds: z.array(z.string().min(1)).max(60).optional(),
  /** Status the client saw, to detect someone else moving the task meanwhile. */
  expectedStatus: z.string().optional(),
});
export type TransitionTaskInput = z.infer<typeof TransitionTaskSchema>;

export const AssignTaskSchema = z.object({
  taskId: z.string().min(1),
  assigneeId: z.string().min(1, "Pick someone"),
});

export const CollaboratorsSchema = z.object({
  taskId: z.string().min(1),
  userIds: z.array(z.string().min(1)).max(10),
});

export const CancelTaskSchema = z.object({
  taskId: z.string().min(1),
  reason: z.string().trim().min(3, "Say why it's cancelled").max(500),
});

export const TickChecklistSchema = z.object({
  taskId: z.string().min(1),
  itemId: z.string().min(1),
  checked: z.boolean(),
});

export const CommentSchema = z.object({
  taskId: z.string().min(1),
  body: z.string().trim().min(1, "Write something").max(4000),
});

export const FileLinkSchema = z.object({
  taskId: z.string().min(1),
  url: z
    .string()
    .trim()
    .max(1000)
    .refine((s) => /^https?:\/\/\S+$/i.test(s), "Paste a link starting with https://"),
  label: optionalText(120),
});

export const RemoveFileSchema = z.object({ taskId: z.string().min(1), fileId: z.string().min(1) });
