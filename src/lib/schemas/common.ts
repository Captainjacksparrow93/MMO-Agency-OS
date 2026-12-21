import { z } from "zod";

/** Form fields arrive as "" when empty; treat that as "not provided". */
export const optionalText = (max = 500) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(max).optional(),
  );

export const optionalUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .string()
    .trim()
    .max(1000)
    .refine((s) => /^https?:\/\/\S+$/i.test(s), "Must be a link starting with http:// or https://")
    .optional(),
);

export const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");

export const optionalDateKey = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  dateKey.optional(),
);

export const optionalId = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().min(1).max(64).optional(),
);

export const checkbox = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

/** Flatten Zod issues into { field: message } for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const k = i.path.join(".") || "_";
    if (!out[k]) out[k] = i.message;
  }
  return out;
}
