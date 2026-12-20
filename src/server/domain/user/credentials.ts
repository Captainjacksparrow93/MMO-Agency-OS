import "server-only";
import bcrypt from "bcryptjs";
import { db } from "@/server/db";
import { systemActor } from "../actor";
import { logActivity } from "../activity";
import { emitEvent } from "@/server/events/emit";

export const PASSWORD_COST = 10;

export function hashPassword(plain: string) {
  return bcrypt.hash(plain, PASSWORD_COST);
}

/** Returns the user when email + password match an active account. */
export async function verifyCredentials(email: string, password: string) {
  const user = await db.user.findFirst({
    where: { email: email.toLowerCase(), isActive: true, deletedAt: null },
  });
  // Always run a compare to keep timing similar for unknown emails.
  const hash = user?.passwordHash ?? "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva";
  const ok = await bcrypt.compare(password, hash);
  if (!user || !user.passwordHash || !ok) return null;

  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const actor = systemActor("auth");
    await logActivity(tx, actor, {
      entityType: "user",
      entityId: user.id,
      action: "user.logged_in",
    });
    await emitEvent(tx, actor, "user.logged_in", { userId: user.id });
  });
  return user;
}
