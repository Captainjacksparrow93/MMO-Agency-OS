"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formObject, runAction, type ActionResult } from "@/server/action";
import {
  addClientNote,
  archiveClient,
  createClient,
  updateClient,
} from "@/server/domain/client/service";

export async function createClientAction(
  _prev: ActionResult<{ code: string }> | null,
  fd: FormData,
) {
  const res = await runAction((u) => createClient(u, formObject(fd)));
  if (res.ok) {
    revalidatePath("/", "layout");
    redirect(`/clients/${res.data.code}`);
  }
  return res;
}

export async function updateClientAction(
  _prev: ActionResult<{ code: string }> | null,
  fd: FormData,
) {
  const res = await runAction((u) => updateClient(u, formObject(fd)));
  if (res.ok) {
    revalidatePath("/", "layout");
    redirect(`/clients/${res.data.code}`);
  }
  return res;
}

export async function archiveClientAction(clientId: string) {
  const res = await runAction((u) => archiveClient(u, clientId), "Client archived");
  if (res.ok) {
    revalidatePath("/", "layout");
    redirect("/clients");
  }
  return res;
}

export async function addClientNoteAction(
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
) {
  const res = await runAction((u) => addClientNote(u, formObject(fd)), "Note added");
  if (res.ok) revalidatePath("/clients/[code]", "page");
  return res;
}
