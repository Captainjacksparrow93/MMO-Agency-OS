"use server";

import { formObject, runAction, type ActionResult } from "@/server/action";
import { changeOwnPassword } from "@/server/domain/user/service";

export async function changePasswordAction(_prev: ActionResult<void> | null, fd: FormData) {
  return runAction((u) => changeOwnPassword(u, formObject(fd)), "Password changed");
}
