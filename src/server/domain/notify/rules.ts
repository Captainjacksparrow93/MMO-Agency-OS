/**
 * Who gets notified about what (PURE). Inputs are a domain event plus the
 * facts needed to resolve people; output is a list of notifications to create.
 * Preferences are applied afterwards by `wants`.
 */

export type NotifyKind =
  "assigned" | "mentioned" | "review" | "revision" | "client_review" | "spilled" | "digest";

export type NotifyPrefs = {
  /** Which kinds of nudges a person wants (in-app always shows; these gate WhatsApp/email). */
  kinds: Record<Exclude<NotifyKind, "digest">, boolean>;
  digest: boolean;
  channels: { email: boolean; whatsapp: boolean };
};

export const DEFAULT_PREFS: NotifyPrefs = {
  kinds: {
    assigned: true,
    mentioned: true,
    review: true,
    revision: true,
    client_review: true,
    spilled: true,
  },
  digest: true,
  channels: { email: true, whatsapp: false },
};

export function parsePrefs(json: unknown): NotifyPrefs {
  const j = (json ?? {}) as Partial<NotifyPrefs>;
  return {
    kinds: { ...DEFAULT_PREFS.kinds, ...(j.kinds ?? {}) },
    digest: j.digest ?? DEFAULT_PREFS.digest,
    channels: { ...DEFAULT_PREFS.channels, ...(j.channels ?? {}) },
  };
}

/** Should this be forwarded outside the app (WhatsApp/email via n8n)? */
export function wants(prefs: NotifyPrefs, kind: NotifyKind): boolean {
  if (!prefs.channels.email && !prefs.channels.whatsapp) return false;
  return kind === "digest" ? prefs.digest : prefs.kinds[kind];
}

export type TaskFacts = {
  code: string;
  title: string;
  assigneeId: string | null;
  executionPmId: string | null;
  commsPmId: string | null;
};

export type EventInput = {
  type: string;
  actorId: string | null;
  payload: Record<string, unknown>;
  task?: TaskFacts;
  /** Fallback PMs when a client has none assigned. */
  executionPms: string[];
  commsPms: string[];
};

export type Draft = {
  userId: string;
  kind: NotifyKind;
  title: string;
  body?: string;
  href?: string;
};

const uniq = (ids: (string | null | undefined)[]) => [...new Set(ids.filter(Boolean) as string[])];

export function notificationsFor(e: EventInput): Draft[] {
  const t = e.task;
  if (!t) return [];
  const href = `/tasks/${t.code}`;
  const notMe = (ids: (string | null | undefined)[]) => uniq(ids).filter((id) => id !== e.actorId);
  const out: Draft[] = [];
  switch (e.type) {
    case "task.assigned":
      for (const u of notMe([e.payload.assigneeId as string]))
        out.push({
          userId: u,
          kind: "assigned",
          title: `You were assigned ${t.code}`,
          body: t.title,
          href,
        });
      break;
    case "comment.created":
      for (const u of notMe((e.payload.mentions as string[]) ?? []))
        out.push({
          userId: u,
          kind: "mentioned",
          title: `You were mentioned on ${t.code}`,
          body: t.title,
          href,
        });
      break;
    case "task.submitted": {
      const stage = e.payload.reviewStage;
      const who =
        stage === "CLIENT"
          ? t.commsPmId
            ? [t.commsPmId]
            : e.commsPms
          : t.executionPmId
            ? [t.executionPmId]
            : e.executionPms;
      for (const u of notMe(who))
        out.push({
          userId: u,
          kind: stage === "CLIENT" ? "client_review" : "review",
          title:
            stage === "CLIENT"
              ? `${t.code} is ready to send to the client`
              : `${t.code} is waiting for internal review`,
          body: t.title,
          href,
        });
      break;
    }
    case "task.status_changed":
      if (e.payload.to === "REVISION")
        for (const u of notMe([t.assigneeId]))
          out.push({
            userId: u,
            kind: "revision",
            title: `Changes requested on ${t.code}`,
            body: t.title,
            href,
          });
      break;
    case "task.spilled":
      for (const u of notMe([t.assigneeId]))
        out.push({
          userId: u,
          kind: "spilled",
          title: `${t.code} moved to ${String(e.payload.newDueDate)}`,
          body: t.title,
          href,
        });
      break;
  }
  return out;
}
