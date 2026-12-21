"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action";
import { createAgent, revokeAgent } from "@/server/domain/agent/service";
import {
  listNotifications,
  markNotificationsRead,
  saveMyNotifySettings,
} from "@/server/domain/notify/service";
import {
  deleteWebhook,
  revealWebhookSecret,
  saveWebhook,
  sendTestWebhook,
} from "@/server/domain/webhook/service";

const done = <T>(res: Awaited<ReturnType<typeof runAction<T>>>) => {
  if (res.ok) revalidatePath("/", "layout");
  return res;
};

export async function saveWebhookAction(input: unknown) {
  return done(await runAction((u) => saveWebhook(u, input), "Webhook saved"));
}
export async function deleteWebhookAction(id: string) {
  return done(await runAction((u) => deleteWebhook(u, String(id)), "Webhook removed"));
}
export async function webhookSecretAction(id: string, rotate: boolean) {
  return done(
    await runAction(
      (u) => revealWebhookSecret(u, String(id), !!rotate),
      rotate ? "Secret rotated" : undefined,
    ),
  );
}
export async function testWebhookAction(id: string) {
  return done(
    await runAction(
      (u) => sendTestWebhook(u, String(id)),
      (r) => (r.ok ? `Delivered (HTTP ${r.statusCode})` : `Failed: ${r.error}`),
    ),
  );
}
export async function createAgentAction(input: unknown) {
  return done(await runAction((u) => createAgent(u, input), "API key created — copy it now"));
}
export async function revokeAgentAction(id: string) {
  return done(await runAction((u) => revokeAgent(u, String(id)), "Key revoked"));
}
export async function notificationsAction() {
  return runAction((u) => listNotifications(u));
}
export async function markReadAction(ids: string[] | "all") {
  return runAction((u) =>
    markNotificationsRead(u, ids === "all" ? "all" : (ids ?? []).map(String)),
  );
}
export async function saveNotifySettingsAction(input: unknown) {
  return done(
    await runAction((u) => saveMyNotifySettings(u, input), "Notification settings saved"),
  );
}
