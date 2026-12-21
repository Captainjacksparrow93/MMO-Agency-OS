import "server-only";
import bcrypt from "bcryptjs";
import { db } from "@/server/db";
import { assertCan } from "@/server/auth/permissions";
import { emitEvent } from "@/server/events/emit";
import {
  ChangePasswordSchema,
  CreateUserSchema,
  ResetPasswordSchema,
  UpdateTaskTypeSchema,
  UpdateUserSchema,
} from "@/lib/schemas/user";
import { logActivity } from "../activity";
import type { Actor } from "../actor";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { hashPassword } from "./credentials";

export async function listUsers(actor: Actor) {
  assertCan(actor, "user.manage");
  return db.user.findMany({
    where: { deletedAt: null },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      title: true,
      roles: true,
      colour: true,
      avatarUrl: true,
      dailyTaskLimit: true,
      isActive: true,
      lastLoginAt: true,
    },
  });
}

export async function createUser(actor: Actor, raw: unknown) {
  assertCan(actor, "user.manage");
  const input = CreateUserSchema.parse(raw);
  const exists = await db.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (exists) throw invalid("That email is already in use.", { email: "Already in use" });
  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        title: input.title ?? null,
        roles: input.roles,
        colour: input.colour,
        dailyTaskLimit: input.dailyTaskLimit,
        passwordHash,
      },
    });
    await logActivity(tx, actor, {
      entityType: "user",
      entityId: u.id,
      action: "user.created",
      data: { roles: input.roles },
    });
    await emitEvent(tx, actor, "user.created", { userId: u.id });
    return { id: u.id };
  });
}

export async function updateUser(actor: Actor, raw: unknown) {
  assertCan(actor, "user.manage");
  const input = UpdateUserSchema.parse(raw);
  const before = await db.user.findFirst({ where: { id: input.userId, deletedAt: null } });
  if (!before) throw notFound("User");
  if (actor.type === "USER" && actor.id === before.id) {
    if (!input.isActive) throw conflict("You can't deactivate yourself.");
    if (before.roles.includes("ADMIN") && !input.roles.includes("ADMIN"))
      throw conflict("You can't remove your own Admin role.");
  }
  if (before.roles.includes("ADMIN") && (!input.roles.includes("ADMIN") || !input.isActive)) {
    const admins = await db.user.count({
      where: { roles: { has: "ADMIN" }, isActive: true, deletedAt: null },
    });
    if (admins <= 1) throw conflict("Monk OS needs at least one active Admin.");
  }
  const next = {
    name: input.name,
    title: input.title ?? null,
    roles: input.roles,
    colour: input.colour,
    dailyTaskLimit: input.dailyTaskLimit,
    isActive: input.isActive,
  };
  const fields = (Object.keys(next) as (keyof typeof next)[]).filter(
    (k) => JSON.stringify(next[k]) !== JSON.stringify(before[k]),
  );
  if (!fields.length) return;
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: before.id }, data: next });
    await logActivity(tx, actor, {
      entityType: "user",
      entityId: before.id,
      action: "user.updated",
      data: { fields },
    });
    await emitEvent(tx, actor, "user.updated", { userId: before.id, fields });
  });
}

export async function resetPassword(actor: Actor, raw: unknown) {
  assertCan(actor, "user.manage");
  const input = ResetPasswordSchema.parse(raw);
  const user = await db.user.findFirst({
    where: { id: input.userId, deletedAt: null },
    select: { id: true },
  });
  if (!user) throw notFound("User");
  const passwordHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await logActivity(tx, actor, {
      entityType: "user",
      entityId: user.id,
      action: "user.password_reset",
    });
  });
}

export async function changeOwnPassword(actor: Actor, raw: unknown) {
  if (actor.type !== "USER") throw forbidden();
  const input = ChangePasswordSchema.parse(raw);
  const user = await db.user.findUnique({
    where: { id: actor.id },
    select: { id: true, passwordHash: true },
  });
  if (!user?.passwordHash || !(await bcrypt.compare(input.current, user.passwordHash)))
    throw invalid("Your current password is wrong.", { current: "Wrong password" });
  const passwordHash = await hashPassword(input.next);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await logActivity(tx, actor, {
      entityType: "user",
      entityId: user.id,
      action: "user.password_changed",
    });
  });
}

export async function listTaskTypes() {
  return db.taskType.findMany({ orderBy: { order: "asc" } });
}

/** Codes are permanent (they're inside task codes); names and flags can change. */
export async function updateTaskType(actor: Actor, raw: unknown) {
  assertCan(actor, "settings.manage");
  const input = UpdateTaskTypeSchema.parse(raw);
  const before = await db.taskType.findUnique({ where: { code: input.code } });
  if (!before) throw notFound("Task type");
  const { code, ...next } = input;
  const fields = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== before[k]);
  if (!fields.length) return;
  await db.$transaction(async (tx) => {
    await tx.taskType.update({ where: { code }, data: next });
    await logActivity(tx, actor, {
      entityType: "setting",
      entityId: `taskType:${code}`,
      action: "task_type.updated",
      data: { fields },
    });
    await emitEvent(tx, actor, "task_type.updated", { code, fields });
  });
}
