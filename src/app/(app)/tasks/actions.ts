"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action";
import {
  addComment,
  addFileLink,
  assignTask,
  cancelTask,
  createAdhocTask,
  createTasks,
  removeFile,
  setCollaborators,
  tickChecklistItem,
  transitionTask,
  updateTask,
} from "@/server/domain/task/service";
import { pullLatestChecklist, skipChecklistItem } from "@/server/domain/sop/service";

/*
 * Thin Server Actions: each authenticates (runAction), calls ONE domain
 * function and refreshes the UI. Inputs are validated by the domain's Zod
 * schemas, never trusted from the browser.
 */

const refresh = () => revalidatePath("/", "layout");

async function act<T>(
  fn: Parameters<typeof runAction<T>>[0],
  message?: string | ((d: T) => string),
) {
  const res = await runAction(fn, message);
  if (res.ok) refresh();
  return res;
}

export async function createTasksAction(input: unknown) {
  return act(
    (u) => createTasks(u, input),
    (d) => `${d.count} task${d.count === 1 ? "" : "s"} created`,
  );
}

export async function createAdhocTaskAction(input: unknown) {
  return act(
    (u) => createAdhocTask(u, input),
    (d) => `Ad-hoc task ${d.code} created`,
  );
}

export async function transitionTaskAction(input: unknown) {
  return act(
    (u) => transitionTask(u, input),
    (d) => d.label,
  );
}

export async function updateTaskAction(input: unknown) {
  return act((u) => updateTask(u, input), "Saved");
}

export async function assignTaskAction(input: unknown) {
  return act((u) => assignTask(u, input), "Reassigned");
}

export async function setCollaboratorsAction(input: unknown) {
  return act((u) => setCollaborators(u, input), "Collaborators updated");
}

export async function cancelTaskAction(input: unknown) {
  return act((u) => cancelTask(u, input), "Task cancelled");
}

export async function tickChecklistAction(input: unknown) {
  return act((u) => tickChecklistItem(u, input));
}

export async function addCommentAction(input: unknown) {
  return act((u) => addComment(u, input), "Comment posted");
}

export async function addFileLinkAction(input: unknown) {
  return act((u) => addFileLink(u, input), "Link added");
}

export async function removeFileAction(input: unknown) {
  return act((u) => removeFile(u, input), "Link removed");
}

export async function pullLatestChecklistAction(input: unknown) {
  return act(
    (u) => pullLatestChecklist(u, input),
    (d) => `Checklist updated: ${d.added} new, ${d.changed} changed, ${d.removed} removed`,
  );
}

export async function skipChecklistItemAction(input: unknown) {
  return act((u) => skipChecklistItem(u, input), "Item skipped");
}
