import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "./index";
import { db } from "@/server/db";
import type { UserActor } from "@/server/domain/actor";
import { can, type Action, type Resource } from "./permissions";

export type CurrentUser = UserActor & {
  email: string;
  colour: string;
  avatarUrl: string | null;
  title: string | null;
};

/** The signed-in, active user (fresh from the DB), or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findFirst({ where: { id, isActive: true, deletedAt: null } });
  if (!user) return null;
  return {
    type: "USER",
    id: user.id,
    name: user.name,
    email: user.email,
    roles: user.roles,
    colour: user.colour,
    avatarUrl: user.avatarUrl,
    title: user.title,
  };
});

/** For pages/layouts: redirect to /login when not signed in. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** For pages: render a 403-style redirect when the user lacks permission. */
export async function requirePermission(action: Action, resource?: Resource) {
  const user = await requireUser();
  if (!can(user, action, resource)) redirect("/?denied=" + encodeURIComponent(action));
  return user;
}
