import { z } from "zod";
import { ChecklistPhase, Platform, SopKind } from "@/generated/prisma/enums";
import { optionalUrl } from "./common";

export const SopItemInput = z.object({
  /** Existing item id (keeps tick history linked); omit for new items. */
  id: z.string().min(1).optional(),
  text: z.string().trim().min(3, "Write the checklist item").max(300),
  isRequired: z.boolean(),
  phase: z.enum(ChecklistPhase),
  helpUrl: optionalUrl,
});

export const SaveSopSchema = z
  .object({
    sopId: z.string().min(1).optional(),
    kind: z.enum(SopKind),
    clientId: z.string().min(1).optional(),
    title: z.string().trim().min(3, "Give it a title").max(120),
    taskTypes: z.array(z.string().regex(/^[A-Z]{2}$/)).max(20),
    platforms: z.array(z.enum(Platform)).max(20),
    isActive: z.boolean(),
    items: z.array(SopItemInput).min(1, "Add at least one item").max(60),
    changeNote: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().max(300).optional(),
    ),
  })
  .refine((v) => v.kind === "STANDARD" || !!v.clientId, {
    path: ["clientId"],
    message: "Pick the client these instructions belong to",
  });
export type SaveSopInput = z.infer<typeof SaveSopSchema>;

export const SkipItemSchema = z.object({
  taskId: z.string().min(1),
  itemId: z.string().min(1),
  reason: z.string().trim().min(3, "Say why it's skipped").max(300),
});

export const PullLatestSchema = z.object({ taskId: z.string().min(1) });
