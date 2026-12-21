import { z } from "zod";
import { Role } from "@/generated/prisma/enums";
import { optionalText } from "./common";

const roles = z.array(z.enum(Role)).min(1, "Pick at least one role");
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #22d3ee");
const limit = z.coerce.number().int().min(1).max(40);
export const password = z
  .string()
  .min(10, "At least 10 characters")
  .max(200)
  .refine((s) => /[a-zA-Z]/.test(s) && /\d/.test(s), "Use letters and at least one number");

export const CreateUserSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  email: z.email("Enter a valid email").trim().toLowerCase(),
  title: optionalText(80),
  roles,
  colour,
  dailyTaskLimit: limit,
  password,
});
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = z.object({
  userId: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  title: optionalText(80),
  roles,
  colour,
  dailyTaskLimit: limit,
  isActive: z.boolean(),
});
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

export const ResetPasswordSchema = z.object({ userId: z.string().min(1), password });

export const ChangePasswordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: password,
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export const UpdateTaskTypeSchema = z.object({
  code: z.string().regex(/^[A-Z]{2}$/),
  name: z.string().trim().min(2).max(40),
  defaultRequiresPublishing: z.boolean(),
  isSocial: z.boolean(),
  isActive: z.boolean(),
});
