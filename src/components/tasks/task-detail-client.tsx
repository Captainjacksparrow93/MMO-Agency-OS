"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Ban,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  CornerDownRight,
  Pencil,
  Split,
  RefreshCw,
  Send,
  Trash2,
  UserCog,
} from "lucide-react";
import type { ActionResult } from "@/server/action";
import type { TransitionOption } from "@/server/domain/task/transitions";
import {
  addCommentAction,
  addFileLinkAction,
  assignTaskAction,
  cancelTaskAction,
  pullLatestChecklistAction,
  splitTaskAction,
  removeFileAction,
  setCollaboratorsAction,
  skipChecklistItemAction,
  tickChecklistAction,
  transitionTaskAction,
  updateTaskAction,
} from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { ChecklistItem } from "@/components/ui/checklist-item";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Select } from "@/components/ui/select";
import { SpillDialog } from "./spill-dialog";
import { useToast } from "@/components/ui/toast";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { mentionHandle } from "@/server/domain/task/mentions";
import { PRIORITY_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Run a server action, toast the outcome, return the result. */
function useAction() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<ActionResult<T>>, opts: { quiet?: boolean } = {}) =>
    new Promise<ActionResult<T>>((resolve) =>
      start(async () => {
        const res = await fn();
        if (res.ok) {
          if (res.message && !opts.quiet) toast({ title: res.message, tone: "success" });
        } else if (!res.fieldErrors) toast({ title: res.error, tone: "error" });
        resolve(res);
      }),
    );
  return { run, pending };
}

/* ───────────────────────── next-step bar ───────────────────────── */

type InputKind = "note" | "schedule" | "publish" | null;
const NEEDS: Record<string, InputKind> = {
  hold: "note",
  request_revision_internal: "note",
  request_revision_client: "note",
  schedule: "schedule",
  publish: "publish",
};
const PROMPT: Record<string, { title: string; label: string; placeholder?: string }> = {
  hold: {
    title: "Put on hold",
    label: "Why is it blocked?",
    placeholder: "Waiting for product photos from client",
  },
  request_revision_internal: {
    title: "Request revision",
    label: "What needs to change?",
    placeholder: "Logo too small; caption missing CTA",
  },
  request_revision_client: {
    title: "Client wants changes",
    label: "Client feedback",
    placeholder: "Client asked for a warmer colour grade",
  },
  schedule: { title: "Mark scheduled", label: "Scheduled for (IST)" },
  publish: {
    title: "Mark published",
    label: "Live post URL",
    placeholder: "https://instagram.com/p/…",
  },
};

const TONE_VARIANT = {
  default: "secondary",
  warning: "warning",
  danger: "danger",
  success: "success",
} as const;

export type FailOption = {
  id: string;
  text: string;
  kind: "STANDARD" | "CLIENT";
  phase: "SUBMIT" | "REVIEW";
};
const OTHER_FAILURE = "__other__";

export function NextStepBar({
  taskId,
  status,
  transitions,
  waitingOn,
  failOptions = [],
}: {
  taskId: string;
  status: string;
  transitions: TransitionOption[];
  waitingOn: string | null;
  /** Checklist items a reviewer can mark as failed when requesting an internal revision. */
  failOptions?: FailOption[];
}) {
  const { run, pending } = useAction();
  const [open, setOpen] = useState<TransitionOption | null>(null);
  const [value, setValue] = useState("");
  const [failed, setFailed] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const primary =
    transitions.find((t) => t.primary && !t.blockedBy.length) ?? transitions.find((t) => t.primary);
  const others = transitions.filter((t) => t !== primary);
  const picksFailures = open?.id === "request_revision_internal" && failOptions.length > 0;

  const fire = async (t: TransitionOption, extra: Record<string, unknown> = {}) => {
    const res = await run(() =>
      transitionTaskAction({ taskId, transition: t.id, expectedStatus: status, ...extra }),
    );
    if (res.ok) {
      setOpen(null);
      setValue("");
      setFailed([]);
      setError(null);
    } else setError(res.error);
  };
  const click = (t: TransitionOption) => {
    if (NEEDS[t.id]) {
      setError(null);
      setValue("");
      setFailed([]);
      setOpen(t);
    } else void fire(t);
  };
  const submitDialog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!open) return;
    if (picksFailures && !failed.length) return setError("Pick which checklist item(s) failed");
    const kind = NEEDS[open.id];
    void fire(
      open,
      kind === "note"
        ? { note: value, ...(picksFailures ? { failedItemIds: failed } : {}) }
        : kind === "schedule"
          ? { scheduledAt: value }
          : { publishedUrl: value },
    );
  };

  return (
    <div className="glass border-accent/20 rounded-xl p-3" data-testid="next-step-bar">
      {transitions.length === 0 ? (
        <p className="text-fg-muted flex items-center gap-2 text-sm">
          <Lock className="size-4" /> {waitingOn ?? "Nothing for you to do on this task right now."}
        </p>
      ) : (
        <div className="space-y-2">
          {!primary && waitingOn && (
            <p className="text-fg-muted flex items-center gap-2 text-sm">
              <Lock className="size-4" /> {waitingOn}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {primary && (
              <Button
                onClick={() => click(primary)}
                disabled={pending || primary.blockedBy.length > 0}
                data-testid="primary-action"
              >
                {pending ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                {primary.label}
              </Button>
            )}
            {others.map((t) => (
              <Button
                key={t.id}
                size="sm"
                variant={TONE_VARIANT[t.tone]}
                onClick={() => click(t)}
                disabled={pending || t.blockedBy.length > 0}
                title={t.blockedBy.join(" · ") || undefined}
              >
                {t.label}
              </Button>
            ))}
          </div>
          {primary && primary.blockedBy.length > 0 && (
            <p
              className="text-warning flex items-center gap-1.5 text-xs"
              data-testid="blocked-reason"
            >
              <Lock className="size-3.5" /> {primary.blockedBy.join(" · ")}
            </p>
          )}
        </div>
      )}

      <Dialog
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? PROMPT[open.id]!.title : ""}
        className={picksFailures ? "max-w-lg" : undefined}
      >
        {open && (
          <form onSubmit={submitDialog} className="space-y-3">
            {picksFailures && (
              <fieldset data-testid="failed-items">
                <legend className="text-fg-muted mb-1.5 text-xs font-medium">
                  Which checklist items failed?{" "}
                  <span className="text-fg-subtle">(builds the common-mistakes report)</span>
                </legend>
                <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                  {[
                    ...failOptions,
                    {
                      id: OTHER_FAILURE,
                      text: "Something not on the checklist",
                      kind: "STANDARD" as const,
                      phase: "SUBMIT" as const,
                    },
                  ].map((o) => (
                    <label
                      key={o.id}
                      className={cn(
                        "flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-1.5 text-sm",
                        failed.includes(o.id)
                          ? "border-danger/40 bg-danger/10"
                          : "border-border hover:bg-surface-hover",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-[var(--danger)]"
                        checked={failed.includes(o.id)}
                        onChange={(e) =>
                          setFailed((f) =>
                            e.target.checked ? [...f, o.id] : f.filter((x) => x !== o.id),
                          )
                        }
                      />
                      <span className="flex-1">
                        {o.text}
                        {o.kind === "CLIENT" && (
                          <span className="text-warning ml-1.5 text-[10px]">
                            client instruction
                          </span>
                        )}
                        {o.phase === "REVIEW" && (
                          <span className="text-status-review ml-1.5 text-[10px]">review</span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div>
              <Label htmlFor="transition-input">{PROMPT[open.id]!.label}</Label>
              {NEEDS[open.id] === "note" ? (
                <Textarea
                  id="transition-input"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder={PROMPT[open.id]!.placeholder}
                  required
                  minLength={3}
                />
              ) : (
                <Input
                  id="transition-input"
                  type={NEEDS[open.id] === "schedule" ? "datetime-local" : "url"}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder={PROMPT[open.id]!.placeholder}
                  required
                />
              )}
              <FieldError>{error}</FieldError>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending}
                variant={open.tone === "default" ? "primary" : TONE_VARIANT[open.tone]}
              >
                {pending && <Loader2 className="animate-spin" />} {open.label}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}

/* ───────────────────────── checklist ───────────────────────── */

export type ChecklistRow = {
  id: string;
  text: string;
  kind: "STANDARD" | "CLIENT";
  phase: "SUBMIT" | "REVIEW";
  required: boolean;
  helpUrl: string | null;
  checked: boolean;
  skippedReason: string | null;
  meta: string | null;
  failed: boolean;
};

type Patch = { id: string; checked?: boolean; skippedReason?: string | null };

export function Checklist({
  taskId,
  items,
  canTick,
  canReview,
  showReview,
  hint,
}: {
  taskId: string;
  items: ChecklistRow[];
  /** Assignee can tick/skip SUBMIT items now. */
  canTick: boolean;
  /** Reviewer can tick REVIEW items now (internal review). */
  canReview: boolean;
  /** Show the reviewer checklist section at all. */
  showReview: boolean;
  hint?: string | null;
}) {
  const { run, pending } = useAction();
  const [optimistic, apply] = useOptimistic(items, (state, p: Patch) =>
    state.map((i) =>
      i.id === p.id
        ? {
            ...i,
            ...(p.checked !== undefined
              ? {
                  checked: p.checked,
                  skippedReason: null,
                  meta: p.checked ? "You · just now" : null,
                }
              : {}),
            ...(p.skippedReason !== undefined
              ? { skippedReason: p.skippedReason, checked: false }
              : {}),
          }
        : i,
    ),
  );
  const [, start] = useTransition();
  const [skipping, setSkipping] = useState<ChecklistRow | null>(null);
  const [reason, setReason] = useState("");
  const [skipError, setSkipError] = useState<string | null>(null);

  const submitItems = optimistic.filter((i) => i.phase === "SUBMIT");
  const reviewItems = optimistic.filter((i) => i.phase === "REVIEW");
  const addressed = (i: ChecklistRow) => i.checked || (!i.required && !!i.skippedReason);
  const done = submitItems.filter(addressed).length;
  const toggle = (id: string, checked: boolean) =>
    start(async () => {
      apply({ id, checked });
      await run(() => tickChecklistAction({ taskId, itemId: id, checked }), { quiet: true });
    });
  const doSkip = (e: React.FormEvent) => {
    e.preventDefault();
    if (!skipping) return;
    const item = skipping;
    start(async () => {
      apply({ id: item.id, skippedReason: reason });
      const res = await run(() => skipChecklistItemAction({ taskId, itemId: item.id, reason }), {
        quiet: true,
      });
      if (res.ok) {
        setSkipping(null);
        setReason("");
        setSkipError(null);
      } else setSkipError(res.fieldErrors?.reason ?? res.error);
    });
  };
  const row = (i: ChecklistRow, enabled: boolean) => (
    <ChecklistItem
      key={i.id}
      text={i.text}
      kind={i.kind}
      required={i.required}
      helpUrl={i.helpUrl}
      checked={i.checked}
      meta={i.meta}
      failed={i.failed}
      skippedReason={i.skippedReason}
      disabled={!enabled}
      onToggle={(v) => toggle(i.id, v)}
      onSkip={
        i.phase === "SUBMIT" && enabled
          ? () => {
              setReason("");
              setSkipError(null);
              setSkipping(i);
            }
          : undefined
      }
    />
  );
  const client = submitItems.filter((i) => i.kind === "CLIENT");
  const standard = submitItems.filter((i) => i.kind === "STANDARD");
  const reviewDone = reviewItems.filter((i) => i.checked || !i.required).length;

  return (
    <div className="space-y-3">
      <ProgressBar value={done} max={submitItems.length || 1} label="Checklist items done" />
      <p className="text-fg-subtle text-xs">
        <span className="tabular font-mono">
          {done}/{submitItems.length}
        </span>{" "}
        items done (optional items can be skipped with a reason)
        {hint ? ` · ${hint}` : ""}
      </p>
      {client.length > 0 && (
        <div className="space-y-1.5" data-testid="client-instructions">
          {client.map((i) => row(i, canTick))}
        </div>
      )}
      <div className="space-y-1.5">{standard.map((i) => row(i, canTick))}</div>

      {showReview && reviewItems.length > 0 && (
        <div
          className="border-status-review/25 bg-status-review/[0.05] space-y-1.5 rounded-xl border p-3"
          data-testid="review-checklist"
        >
          <p className="text-status-review flex items-center justify-between text-xs font-semibold tracking-wide uppercase">
            Reviewer checklist
            <span className="tabular font-mono font-normal normal-case">
              {reviewDone}/{reviewItems.length}
            </span>
          </p>
          {reviewItems.map((i) => row(i, canReview))}
          {!canReview && (
            <p className="text-fg-subtle text-[11px]">
              Ticked by the Execution PM during internal review.
            </p>
          )}
        </div>
      )}

      <Dialog
        open={!!skipping}
        onClose={() => setSkipping(null)}
        title="Skip optional item"
        description={skipping?.text}
      >
        <form onSubmit={doSkip} className="space-y-3">
          <div>
            <Label htmlFor="skip-reason">Why skip it?</Label>
            <Input
              id="skip-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="No trending audio fits this brand"
              required
              minLength={3}
            />
            <FieldError>{skipError}</FieldError>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSkipping(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              Skip item
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

/** "SOP updated — 2 new items" banner with Pull latest (PLAN §4.3.2). */
export function SopUpdatedBanner({
  taskId,
  diff,
  canPull,
}: {
  taskId: string;
  diff: { summary: string; added: string[]; changed: string[]; removed: string[] };
  canPull: boolean;
}) {
  const { run, pending } = useAction();
  const [show, setShow] = useState(false);
  return (
    <div
      className="border-accent/30 bg-accent/[0.07] rounded-xl border p-3"
      data-testid="sop-updated"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm">
          <RefreshCw className="text-accent size-4" /> <b className="font-medium">SOP updated</b> —{" "}
          {diff.summary}
          <button
            type="button"
            className="text-fg-muted text-xs underline-offset-2 hover:underline"
            onClick={() => setShow((v) => !v)}
          >
            {show ? "hide" : "what changed?"}
          </button>
        </p>
        {canPull && (
          <Button
            size="sm"
            onClick={() => run(() => pullLatestChecklistAction({ taskId }))}
            disabled={pending}
          >
            {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} Pull latest
          </Button>
        )}
      </div>
      {show && (
        <ul className="text-fg-muted mt-2 space-y-0.5 text-xs">
          {diff.added.map((t) => (
            <li key={"a" + t}>
              <span className="text-success">+ new</span> {t}
            </li>
          ))}
          {diff.changed.map((t) => (
            <li key={"c" + t}>
              <span className="text-warning">~ changed</span> {t}{" "}
              <span className="text-fg-subtle">(needs re-ticking)</span>
            </li>
          ))}
          {diff.removed.map((t) => (
            <li key={"r" + t}>
              <span className="text-danger">− removed</span> {t}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────────────────────── comments ───────────────────────── */

export function CommentBox({
  taskId,
  people,
}: {
  taskId: string;
  people: { id: string; name: string }[];
}) {
  const { run, pending } = useAction();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const query = /@([\w.]*)$/.exec(body)?.[1]?.toLowerCase();
  const suggestions =
    query !== undefined
      ? people.filter((p) => mentionHandle(p.name).startsWith(query.replace(/\W/g, ""))).slice(0, 5)
      : [];
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await run(() => addCommentAction({ taskId, body }));
    if (res.ok) {
      setBody("");
      setError(null);
    } else setError(res.fieldErrors?.body ?? res.error);
  };
  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="relative">
        <Textarea
          aria-label="Comment"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a comment… use @name to mention someone"
          className="min-h-20"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
          }}
        />
        {suggestions.length > 0 && (
          <div className="glass bg-bg-elevated absolute bottom-full left-0 z-10 mb-1 w-56 overflow-hidden rounded-lg p-1 shadow-xl">
            {suggestions.map((p) => (
              <button
                type="button"
                key={p.id}
                className="hover:bg-surface-hover block w-full rounded px-2 py-1.5 text-left text-sm"
                onClick={() => setBody((b) => b.replace(/@[\w.]*$/, `@${mentionHandle(p.name)} `))}
              >
                {p.name}{" "}
                <span className="text-fg-subtle font-mono text-xs">@{mentionHandle(p.name)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <FieldError>{error}</FieldError>
      <div className="flex items-center justify-between">
        <span className="text-fg-subtle text-[11px]">Ctrl/⌘ + Enter to post</span>
        <Button size="sm" type="submit" disabled={pending || !body.trim()}>
          {pending ? <Loader2 className="animate-spin" /> : <Send />} Comment
        </Button>
      </div>
    </form>
  );
}

/** Render comment text with @mentions highlighted. */
export function CommentBody({ body }: { body: string }) {
  const parts = body.split(/(@[A-Za-z][\w.]*)/g);
  return (
    <p className="text-fg text-sm whitespace-pre-wrap">
      {parts.map((p, i) =>
        p.startsWith("@") ? (
          <span key={i} className="text-accent font-medium">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </p>
  );
}

/* ───────────────────────── files ───────────────────────── */

export function FileLinks({
  taskId,
  files,
  canAttach,
}: {
  taskId: string;
  files: { id: string; url: string; label: string | null }[];
  canAttach: boolean;
}) {
  const { run, pending } = useAction();
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await run(() => addFileLinkAction({ taskId, url, label }));
    if (res.ok) {
      setUrl("");
      setLabel("");
      setError(null);
    } else setError(res.fieldErrors?.url ?? res.error);
  };
  const host = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return u;
    }
  };
  return (
    <div className="space-y-2">
      {files.length === 0 && (
        <p className="text-fg-subtle text-xs">No files yet. Add Drive, Canva or Frame.io links.</p>
      )}
      {files.map((f) => (
        <div
          key={f.id}
          className="border-border bg-surface-strong/60 group flex items-center gap-2 rounded-lg border px-3 py-2"
        >
          <Link2 className="text-fg-subtle size-4 shrink-0" />
          <a
            href={f.url}
            target="_blank"
            rel="noreferrer"
            className="hover:text-accent min-w-0 flex-1 truncate text-sm"
          >
            {f.label || host(f.url)}
            <span className="text-fg-subtle ml-2 text-[11px]">{host(f.url)}</span>
          </a>
          <ExternalLink className="text-fg-subtle size-3.5" />
          {canAttach && (
            <button
              type="button"
              aria-label="Remove link"
              className="text-fg-subtle hover:text-danger opacity-0 group-hover:opacity-100 focus:opacity-100"
              onClick={() => run(() => removeFileAction({ taskId, fileId: f.id }))}
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      ))}
      {canAttach && (
        <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
          <Input
            aria-label="Link URL"
            type="url"
            required
            placeholder="https://drive.google.com/…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="h-9 flex-[2]"
          />
          <Input
            aria-label="Label"
            placeholder="Label (optional)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="h-9 flex-1"
          />
          <Button size="sm" type="submit" variant="secondary" disabled={pending} className="h-9">
            Add link
          </Button>
        </form>
      )}
      <FieldError>{error}</FieldError>
    </div>
  );
}

/* ───────────────────────── caption / hashtags (assignee) ───────────────────────── */

export function CaptionEditor({
  taskId,
  caption,
  hashtags,
  canEdit,
}: {
  taskId: string;
  caption: string | null;
  hashtags: string | null;
  canEdit: boolean;
}) {
  const { run, pending } = useAction();
  const [c, setC] = useState(caption ?? "");
  const [h, setH] = useState(hashtags ?? "");
  const dirty = c !== (caption ?? "") || h !== (hashtags ?? "");
  if (!canEdit)
    return (
      <div className="space-y-2 text-sm">
        <p className="whitespace-pre-wrap">
          {caption || <span className="text-fg-subtle">No caption yet.</span>}
        </p>
        {hashtags && <p className="text-accent text-xs">{hashtags}</p>}
      </div>
    );
  return (
    <div className="space-y-2">
      <Textarea
        aria-label="Caption"
        placeholder="Caption"
        value={c}
        onChange={(e) => setC(e.target.value)}
      />
      <Input
        aria-label="Hashtags"
        placeholder="#hashtags"
        value={h}
        onChange={(e) => setH(e.target.value)}
        className="h-9"
      />
      {dirty && (
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={pending}
            onClick={() => run(() => updateTaskAction({ taskId, caption: c, hashtags: h }))}
          >
            {pending && <Loader2 className="animate-spin" />} Save caption
          </Button>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── PM controls ───────────────────────── */

type Person = { id: string; name: string };

export function TaskAdminControls({
  task,
  people,
  perms,
}: {
  task: {
    id: string;
    topic: string | null;
    platform: string | null;
    priority: string;
    dueDate: string;
    dueTime: string | null;
    publishDate: string | null;
    requiresPublishing: boolean;
    brief: string;
    assigneeId: string | null;
    collaboratorIds: string[];
    code: string;
    open: boolean;
  };
  people: Person[];
  perms: { edit: boolean; assign: boolean; cancel: boolean; spillover?: boolean; split?: boolean };
}) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [dialog, setDialog] = useState<"edit" | "assign" | "cancel" | "spill" | "split" | null>(
    null,
  );
  const [split, setSplit] = useState({
    topic: "",
    assigneeId: task.assigneeId ?? "",
    dueDate: task.dueDate,
    publishDate: task.publishDate ?? "",
  });
  const doSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await run(() => splitTaskAction({ taskId: task.id, ...split }));
    if (res.ok) {
      setDialog(null);
      router.push(`/tasks/${res.data.code}`);
    } else setFe(res.fieldErrors ?? {});
  };
  const [fe, setFe] = useState<Record<string, string>>({});
  const [form, setForm] = useState(task);
  const [collabs, setCollabs] = useState<string[]>(task.collaboratorIds);
  const [assignee, setAssignee] = useState(task.assigneeId ?? "");
  const [reason, setReason] = useState("");
  const set = (k: keyof typeof form, v: unknown) => setForm((f) => ({ ...f, [k]: v }));

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await run(() =>
      updateTaskAction({
        taskId: task.id,
        topic: form.topic ?? "",
        platform: form.platform ?? "",
        priority: form.priority,
        dueDate: form.dueDate,
        dueTime: form.dueTime ?? "",
        publishDate: form.requiresPublishing ? (form.publishDate ?? "") : "",
        requiresPublishing: form.requiresPublishing,
        brief: form.brief,
      }),
    );
    if (res.ok) setDialog(null);
    else setFe(res.fieldErrors ?? {});
  };
  const saveAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    let ok = true;
    if (assignee && assignee !== task.assigneeId)
      ok = (await run(() => assignTaskAction({ taskId: task.id, assigneeId: assignee }))).ok;
    if (
      ok &&
      JSON.stringify([...collabs].sort()) !== JSON.stringify([...task.collaboratorIds].sort())
    )
      ok = (await run(() => setCollaboratorsAction({ taskId: task.id, userIds: collabs }))).ok;
    if (ok) setDialog(null);
  };
  const doCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await run(() => cancelTaskAction({ taskId: task.id, reason }));
    if (res.ok) {
      setDialog(null);
      router.refresh();
    } else setFe(res.fieldErrors ?? {});
  };

  if (!perms.edit && !perms.assign && !perms.cancel && !perms.spillover) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {perms.spillover && task.open && (
        <Button
          size="sm"
          variant="ghost"
          className="hover:text-warning"
          onClick={() => setDialog("spill")}
        >
          <CornerDownRight /> Spill over
        </Button>
      )}
      {perms.split && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setFe({});
            setDialog("split");
          }}
        >
          <Split /> Split
        </Button>
      )}
      <SpillDialog
        key={dialog === "spill" ? "s1" : "s0"}
        open={dialog === "spill"}
        onClose={() => setDialog(null)}
        taskIds={[task.id]}
        codes={[task.code]}
        defaultDate={task.dueDate}
      />
      <Dialog
        open={dialog === "split"}
        onClose={() => setDialog(null)}
        title={`Split ${task.code}`}
        description="Creates a second task with its own code; this one stays as it is."
      >
        <form onSubmit={doSplit} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="sp-topic">Topic for the new task</Label>
            <Input
              id="sp-topic"
              value={split.topic}
              placeholder={task.topic ? `${task.topic} (part 2)` : "Part 2"}
              onChange={(e) => setSplit({ ...split, topic: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="sp-user">Assignee</Label>
            <Select
              id="sp-user"
              value={split.assigneeId}
              onChange={(e) => setSplit({ ...split, assigneeId: e.target.value })}
              aria-invalid={!!fe.assigneeId}
            >
              <option value="">Pick someone</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <FieldError>{fe.assigneeId}</FieldError>
          </div>
          <div>
            <Label htmlFor="sp-due">Due date</Label>
            <Input
              id="sp-due"
              type="date"
              required
              value={split.dueDate}
              onChange={(e) => setSplit({ ...split, dueDate: e.target.value })}
            />
          </div>
          {task.requiresPublishing && (
            <div>
              <Label htmlFor="sp-pub">Publish date</Label>
              <Input
                id="sp-pub"
                type="date"
                value={split.publishDate}
                onChange={(e) => setSplit({ ...split, publishDate: e.target.value })}
                aria-invalid={!!fe.publishDate}
              />
              <FieldError>{fe.publishDate}</FieldError>
            </div>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Split task
            </Button>
          </div>
        </form>
      </Dialog>
      {perms.edit && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setForm(task);
            setFe({});
            setDialog("edit");
          }}
        >
          <Pencil /> Edit
        </Button>
      )}
      {perms.assign && (
        <Button size="sm" variant="ghost" onClick={() => setDialog("assign")}>
          <UserCog /> Assign
        </Button>
      )}
      {perms.cancel && (
        <Button
          size="sm"
          variant="ghost"
          className="hover:text-danger"
          onClick={() => {
            setFe({});
            setDialog("cancel");
          }}
        >
          <Ban /> Cancel task
        </Button>
      )}

      <Dialog
        open={dialog === "edit"}
        onClose={() => setDialog(null)}
        title="Edit task"
        description="The task code never changes."
        className="max-w-lg"
      >
        <form onSubmit={saveEdit} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="e-topic">Topic</Label>
            <Input
              id="e-topic"
              value={form.topic ?? ""}
              onChange={(e) => set("topic", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="e-platform">Platform</Label>
            <Select
              id="e-platform"
              value={form.platform ?? ""}
              onChange={(e) => set("platform", e.target.value || null)}
              aria-invalid={!!fe.platform}
            >
              <option value="">—</option>
              {Object.entries(PLATFORM_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            <FieldError>{fe.platform}</FieldError>
          </div>
          <div>
            <Label htmlFor="e-priority">Priority</Label>
            <Select
              id="e-priority"
              value={form.priority}
              onChange={(e) => set("priority", e.target.value)}
            >
              {Object.entries(PRIORITY_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="e-due">Due date</Label>
            <Input
              id="e-due"
              type="date"
              required
              value={form.dueDate}
              onChange={(e) => set("dueDate", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="e-time">Due time (optional)</Label>
            <Input
              id="e-time"
              type="time"
              value={form.dueTime ?? ""}
              onChange={(e) => set("dueTime", e.target.value || null)}
            />
          </div>
          <label className="text-fg-muted flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={form.requiresPublishing}
              onChange={(e) => set("requiresPublishing", e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Gets published (needs a publish date, schedule and post URL)
          </label>
          {form.requiresPublishing && (
            <div>
              <Label htmlFor="e-pub">Publish date</Label>
              <Input
                id="e-pub"
                type="date"
                value={form.publishDate ?? ""}
                onChange={(e) => set("publishDate", e.target.value || null)}
                aria-invalid={!!fe.publishDate}
              />
              <FieldError>{fe.publishDate}</FieldError>
            </div>
          )}
          <div className="sm:col-span-2">
            <Label htmlFor="e-brief">Brief</Label>
            <Textarea
              id="e-brief"
              value={form.brief}
              onChange={(e) => set("brief", e.target.value)}
              aria-invalid={!!fe.brief}
            />
            <FieldError>{fe.brief}</FieldError>
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Save
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={dialog === "assign"} onClose={() => setDialog(null)} title="Assign">
        <form onSubmit={saveAssign} className="space-y-3">
          <div>
            <Label htmlFor="a-user">Assignee</Label>
            <Select id="a-user" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="" disabled>
                Pick someone
              </option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <fieldset>
            <legend className="text-fg-muted mb-1.5 text-xs font-medium">Collaborators</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {people
                .filter((p) => p.id !== assignee)
                .map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="accent-[var(--accent)]"
                      checked={collabs.includes(p.id)}
                      onChange={(e) =>
                        setCollabs((c) =>
                          e.target.checked ? [...c, p.id] : c.filter((x) => x !== p.id),
                        )
                      }
                    />
                    {p.name}
                  </label>
                ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Save
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={dialog === "cancel"}
        onClose={() => setDialog(null)}
        title="Cancel this task?"
        description="It leaves the pipeline but stays in history and the audit log."
      >
        <form onSubmit={doCancel} className="space-y-3">
          <div>
            <Label htmlFor="c-reason">Reason</Label>
            <Textarea
              id="c-reason"
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Client dropped this post from the plan"
            />
            <FieldError>{fe.reason}</FieldError>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
              Keep task
            </Button>
            <Button type="submit" variant="danger" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Cancel task
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
