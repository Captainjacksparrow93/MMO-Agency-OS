"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action";
import {
  createUser,
  resetPassword,
  updateTaskType,
  updateUser,
} from "@/server/domain/user/service";

const done = <T>(res: Awaited<ReturnType<typeof runAction<T>>>) => {
  if (res.ok) revalidatePath("/", "layout");
  return res;
};

export async function createUserAction(input: unknown) {
  return done(await runAction((u) => createUser(u, input), "Person added"));
}
export async function updateUserAction(input: unknown) {
  return done(await runAction((u) => updateUser(u, input), "Saved"));
}
export async function resetPasswordAction(input: unknown) {
  return done(await runAction((u) => resetPassword(u, input), "Password reset"));
}
export async function updateTaskTypeAction(input: unknown) {
  return done(await runAction((u) => updateTaskType(u, input), "Task type saved"));
}
