/**
 * SOP versioning maths. PURE module.
 *
 * - `checklistDiff`: what changed between a task's snapshotted checklist and
 *   the latest versions of the SOPs that apply to it ("SOP updated — 2 new
 *   items" banner + "Pull latest").
 * - `versionChanges`: human summary of what changed between two saved SOP
 *   versions (history screen).
 */
import type { ChecklistPhase, Platform, SopKind } from "../../../generated/prisma/enums.ts";

export type SopItemSnapshot = {
  id: string;
  text: string;
  isRequired: boolean;
  phase: ChecklistPhase;
  order: number;
  helpUrl: string | null;
};

export type SopSnapshot = {
  title: string;
  kind: SopKind;
  clientId: string | null;
  taskTypes: string[];
  platforms: Platform[];
  isActive: boolean;
  items: SopItemSnapshot[];
};

export type TaskChecklistRow = {
  id: string;
  sopItemId: string | null;
  sopId: string | null;
  textSnapshot: string;
  isRequired: boolean;
  phase: ChecklistPhase;
  helpUrl: string | null;
};

export type LatestSop = { id: string; kind: SopKind; version: number; items: SopItemSnapshot[] };

export type ChecklistDiff = {
  added: { sop: LatestSop; item: SopItemSnapshot }[];
  changed: { rowId: string; sop: LatestSop; item: SopItemSnapshot }[];
  removed: { rowId: string; text: string }[];
};

/**
 * @param rows    the task's checklist rows (with the SOP each came from)
 * @param latest  the SOPs that apply to the task *now*, with their active items.
 *                Rows whose item isn't in there any more (deactivated, deleted,
 *                or its SOP no longer applies) are reported as removed.
 */
export function checklistDiff(rows: TaskChecklistRow[], latest: LatestSop[]): ChecklistDiff {
  const latestItems = new Map<string, { sop: LatestSop; item: SopItemSnapshot }>();
  for (const sop of latest) for (const item of sop.items) latestItems.set(item.id, { sop, item });
  const seen = new Set<string>();
  const changed: ChecklistDiff["changed"] = [];
  const removed: ChecklistDiff["removed"] = [];
  for (const r of rows) {
    if (!r.sopItemId) continue; // manual items (future) are never touched
    const hit = latestItems.get(r.sopItemId);
    if (!hit) {
      removed.push({ rowId: r.id, text: r.textSnapshot });
      continue;
    }
    seen.add(r.sopItemId);
    const it = hit.item;
    if (
      it.text !== r.textSnapshot ||
      it.isRequired !== r.isRequired ||
      it.phase !== r.phase ||
      (it.helpUrl ?? null) !== (r.helpUrl ?? null)
    )
      changed.push({ rowId: r.id, sop: hit.sop, item: it });
  }
  const added = [...latestItems.values()].filter((x) => !seen.has(x.item.id));
  return { added, changed, removed };
}

export function diffIsEmpty(d: ChecklistDiff) {
  return !d.added.length && !d.changed.length && !d.removed.length;
}

/** "2 new items, 1 changed, 1 removed" */
export function diffSummary(d: ChecklistDiff): string {
  const parts: string[] = [];
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  if (d.added.length) parts.push(n(d.added.length, "new item"));
  if (d.changed.length) parts.push(`${d.changed.length} changed`);
  if (d.removed.length) parts.push(`${d.removed.length} removed`);
  return parts.join(", ");
}

/** Human summary of changes between two SOP versions. */
export function versionChanges(prev: SopSnapshot | null, next: SopSnapshot): string[] {
  if (!prev) return [`Created with ${next.items.length} item${next.items.length === 1 ? "" : "s"}`];
  const out: string[] = [];
  if (prev.title !== next.title) out.push(`Renamed “${prev.title}” → “${next.title}”`);
  if (prev.isActive !== next.isActive) out.push(next.isActive ? "Activated" : "Deactivated");
  const list = (a: string[]) => (a.length ? a.join(", ") : "all");
  if (JSON.stringify([...prev.taskTypes].sort()) !== JSON.stringify([...next.taskTypes].sort()))
    out.push(`Types: ${list(prev.taskTypes)} → ${list(next.taskTypes)}`);
  if (JSON.stringify([...prev.platforms].sort()) !== JSON.stringify([...next.platforms].sort()))
    out.push(`Platforms: ${list(prev.platforms)} → ${list(next.platforms)}`);
  const before = new Map(prev.items.map((i) => [i.id, i]));
  const after = new Map(next.items.map((i) => [i.id, i]));
  for (const i of next.items) {
    const p = before.get(i.id);
    if (!p) out.push(`Added “${i.text}”`);
    else {
      if (p.text !== i.text) out.push(`Reworded “${p.text}” → “${i.text}”`);
      if (p.isRequired !== i.isRequired)
        out.push(`“${i.text}” is now ${i.isRequired ? "required" : "optional"}`);
      if (p.phase !== i.phase)
        out.push(
          `“${i.text}” moved to the ${i.phase === "REVIEW" ? "reviewer" : "assignee"} checklist`,
        );
      if ((p.helpUrl ?? null) !== (i.helpUrl ?? null))
        out.push(`Help link ${i.helpUrl ? "set" : "removed"} on “${i.text}”`);
    }
  }
  for (const p of prev.items) if (!after.has(p.id)) out.push(`Removed “${p.text}”`);
  const order = (s: SopSnapshot) =>
    s.items.map((i) => i.id).filter((id) => before.has(id) && after.has(id));
  if (JSON.stringify(order(prev)) !== JSON.stringify(order(next))) out.push("Reordered items");
  return out.length ? out : ["No changes"];
}

/** Read a stored SopVersion.snapshot (older rows may carry extra fields). */
export function parseSnapshot(json: unknown): SopSnapshot & { changeNote: string | null } {
  const j = (json ?? {}) as Record<string, unknown>;
  const items = (Array.isArray(j.items) ? j.items : []) as Record<string, unknown>[];
  return {
    title: String(j.title ?? ""),
    kind: (j.kind as SopSnapshot["kind"]) ?? "STANDARD",
    clientId: (j.clientId as string | null) ?? null,
    taskTypes: (j.taskTypes as string[]) ?? [],
    platforms: (j.platforms as Platform[]) ?? [],
    isActive: j.isActive !== false,
    changeNote: (j.changeNote as string | null) ?? null,
    items: items
      .filter((i) => i.isActive !== false)
      .map((i) => ({
        id: String(i.id),
        text: String(i.text),
        isRequired: i.isRequired !== false,
        phase: (i.phase as ChecklistPhase) ?? "SUBMIT",
        order: Number(i.order ?? 0),
        helpUrl: (i.helpUrl as string | null) ?? null,
      }))
      .sort((a, b) => a.order - b.order),
  };
}
