import { z } from "zod";
import { Platform, SpilloverReason } from "@/generated/prisma/enums";
import { dateKey, optionalDateKey, optionalText } from "./common";

export const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");

export const PlanLineSchema = z.object({
  id: z.string().min(1).optional(),
  platform: z.preprocess((v) => (v === "" ? null : v), z.enum(Platform).nullable()),
  typeCode: z.string().regex(/^[A-Z]{2}$/, "Pick a type"),
  quantity: z.coerce.number().int().min(1, "At least 1").max(200),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
});

export const SavePlanSchema = z.object({
  clientId: z.string().min(1),
  month: monthKeySchema,
  lines: z.array(PlanLineSchema).max(40),
});
export type SavePlanInput = z.infer<typeof SavePlanSchema>;

export const CopyPlanSchema = z.object({
  clientId: z.string().min(1),
  toMonth: monthKeySchema,
  /** Omit to copy from the client's package default. */
  fromMonth: monthKeySchema.optional(),
});

export const PlanRefSchema = z.object({ clientId: z.string().min(1), month: monthKeySchema });

export const SaveTemplateSchema = z.object({
  clientId: z.string().min(1).optional(),
  name: z.string().trim().min(2, "Name the template").max(80),
  rows: z.array(z.unknown()).min(1).max(100),
});

export const SPILL_REASONS = Object.keys(SpilloverReason) as (keyof typeof SpilloverReason)[];

export const SpillSchema = z
  .object({
    taskIds: z.array(z.string().min(1)).min(1, "Pick at least one task").max(200),
    mode: z.enum(["date", "shift"]),
    newDueDate: optionalDateKey,
    shiftDays: z.coerce.number().int().min(-60).max(120).optional(),
    reason: z.enum(SpilloverReason),
    note: optionalText(500),
  })
  .refine((v) => v.mode !== "date" || !!v.newDueDate, {
    path: ["newDueDate"],
    message: "Pick the new due date",
  })
  .refine((v) => v.mode !== "shift" || (v.shiftDays !== undefined && v.shiftDays !== 0), {
    path: ["shiftDays"],
    message: "Move by at least one day",
  })
  .refine((v) => v.reason !== "OTHER" || (v.note?.length ?? 0) >= 3, {
    path: ["note"],
    message: "Explain the reason",
  });
export type SpillInput = z.infer<typeof SpillSchema>;

export const RescheduleSchema = z.object({ taskId: z.string().min(1), date: dateKey });

export const SplitTaskSchema = z.object({
  taskId: z.string().min(1),
  topic: optionalText(120),
  assigneeId: z.string().min(1, "Assign someone"),
  dueDate: dateKey,
  publishDate: optionalDateKey,
});
