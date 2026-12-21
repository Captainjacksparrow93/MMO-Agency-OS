import "server-only";
import type { TaskDetail, ListTask } from "@/server/domain/task/queries";

/** Stable API shapes (don't leak internal query structures). */
export function apiListTask(t: ListTask) {
  return {
    code: t.code,
    title: t.title,
    kind: t.kind,
    status: t.status,
    reviewStage: t.reviewStage,
    priority: t.priority,
    platform: t.platform,
    type: t.typeCode,
    client: t.client.code,
    assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name } : null,
    dueDate: t.dueDate,
    publishDate: t.publishDate,
    overdue: t.overdue,
    spilled: t.spilloverCount > 0 || !!t.spilledFromMonth,
  };
}

export function apiTaskDetail(d: TaskDetail) {
  const t = d.task;
  return {
    id: t.id,
    code: t.code,
    title: t.title,
    topic: t.topic,
    kind: t.kind,
    status: t.status,
    reviewStage: t.reviewStage,
    revisionSource: t.revisionSource,
    priority: t.priority,
    platform: t.platform,
    type: { code: t.type.code, name: t.type.name },
    client: { code: t.client.code, name: t.client.name },
    assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name } : null,
    dueDate: t.dueDate,
    publishDate: t.publishDate,
    requiresPublishing: t.requiresPublishing,
    brief: t.brief,
    caption: t.caption,
    hashtags: t.hashtags,
    publishedUrl: t.publishedUrl,
    revisionCount: t.revisionCount,
    checklist: t.checklist.map((c) => ({
      id: c.id,
      text: c.textSnapshot,
      kind: c.sopKind,
      phase: c.phase,
      required: c.isRequired,
      checked: !!c.checkedAt,
      skippedReason: c.skippedReason,
      failedInReview: c.failedInReview,
    })),
    clientInstructions: d.instructions.flatMap((s) => s.items.map((i) => i.text)),
    files: t.files.map((f) => ({ url: f.url, label: f.label })),
    comments: t.comments.map((c) => ({
      id: c.id,
      authorType: c.authorType,
      authorId: c.authorId,
      body: c.body,
      createdAt: c.createdAt,
    })),
    /** Transitions this API key may make right now, and what blocks them. */
    transitions: d.transitions.map((x) => ({
      id: x.id,
      label: x.label,
      to: x.to,
      blockedBy: x.blockedBy,
    })),
  };
}
