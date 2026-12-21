/**
 * Catalogue of domain events written to the outbox. Payloads are small and
 * reference ids; consumers (webhooks, notifications, agents) load what they need.
 * Adding an event = add a key here. Renaming one is a breaking change for
 * webhook subscribers (n8n), so don't.
 */
export type DomainEventMap = {
  "task.created": { taskId: string; code: string; clientId: string; kind: "REGULAR" | "ADHOC" };
  "task.updated": { taskId: string; fields: string[] };
  "task.assigned": { taskId: string; assigneeId: string | null; previousAssigneeId: string | null };
  "task.status_changed": { taskId: string; from: string; to: string };
  "task.submitted": { taskId: string; reviewStage: "INTERNAL" | "CLIENT" };
  "task.spilled": { taskId: string; reason: string; fromMonth: string; newDueDate: string };
  "task.cancelled": { taskId: string; reason: string };
  "task.collaborators_changed": { taskId: string; userIds: string[] };
  "task.file_added": { taskId: string; fileId: string };
  "checklist.item_ticked": { taskId: string; itemId: string; checked: boolean };
  "comment.created": { taskId: string; commentId: string; mentions: string[] };
  "sop.updated": { sopId: string; version: number };
  "client.created": { clientId: string; code: string };
  "client.updated": { clientId: string; fields: string[] };
  "client.health_changed": { clientId: string; month: string; score: number; previous?: number };
  "client.archived": { clientId: string };
  "client.note_added": { clientId: string; noteId: string };
  "user.created": { userId: string };
  "user.updated": { userId: string; fields: string[] };
  "task_type.updated": { code: string; fields: string[] };
  "user.logged_in": { userId: string };
};

export type DomainEventType = keyof DomainEventMap;
