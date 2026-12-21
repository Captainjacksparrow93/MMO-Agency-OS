import Link from "next/link";
import {
  CalendarClock,
  CalendarDays,
  CircleAlert,
  CornerDownRight,
  ExternalLink,
  FolderOpen,
  Maximize2,
  MessageSquare,
  Paperclip,
  History,
  ListChecks,
  RotateCcw,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { AssigneeTag, Avatar } from "@/components/ui/avatar";
import { Badge, TaskCode } from "@/components/ui/badge";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { StatusPill } from "@/components/ui/status-pill";
import type { TaskDetail } from "@/server/domain/task/queries";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { STATUS_META } from "@/server/domain/task/status";
import { dueLabel, formatDate, formatDateTime, todayKey } from "@/lib/date";
import { PRIORITY_LABEL, REQUEST_CHANNEL_LABEL, SPILL_REASON_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";
import {
  SopUpdatedBanner,
  CaptionEditor,
  Checklist,
  CommentBody,
  CommentBox,
  FileLinks,
  NextStepBar,
  TaskAdminControls,
  type ChecklistRow,
} from "./task-detail-client";

type Person = TaskDetail["peopleById"][string];

function waitingOn(d: TaskDetail): string {
  const t = d.task;
  const who = t.assignee?.name.split(" ")[0] ?? "the assignee";
  switch (t.status) {
    case "TODO":
      return t.assignee ? `Waiting for ${who} to start.` : "Needs an assignee.";
    case "IN_PROGRESS":
      return `${who} is working on it.`;
    case "IN_REVIEW":
      if (t.reviewStage !== "CLIENT") return "Waiting on internal review (Execution PM).";
      return t.sentToClientAt
        ? `Sent to the client ${formatDateTime(t.sentToClientAt)} — waiting on their approval.`
        : "Approved internally — waiting for the Client Comms PM to send it to the client.";
    case "REVISION":
      return `${who} is making revisions.`;
    case "ON_HOLD":
      return `On hold: ${t.onHoldReason ?? "no reason recorded"}.`;
    case "APPROVED":
      return t.requiresPublishing
        ? "Approved — ready to schedule (Client Comms PM)."
        : "Approved — ready to close.";
    case "SCHEDULED":
      return t.scheduledAt ? `Scheduled for ${formatDateTime(t.scheduledAt)} IST.` : "Scheduled.";
    case "PUBLISHED":
      return "Live — waiting to be closed.";
    case "COMPLETED":
      return "Done. Nice work.";
  }
}

function activityText(a: TaskDetail["activity"][number], people: Record<string, Person>) {
  const d = (a.data ?? {}) as Record<string, unknown>;
  switch (a.action) {
    case "task.created":
      return "created the task";
    case "task.status_changed":
      if (a.fromStatus === a.toStatus)
        return d.transition === "send_to_client"
          ? "marked it sent to the client"
          : "approved it internally → client review";
      return (
        <>
          moved it{" "}
          {a.fromStatus && <b className="font-medium">{STATUS_META[a.fromStatus].label}</b>} →{" "}
          {a.toStatus && <b className="font-medium">{STATUS_META[a.toStatus].label}</b>}
        </>
      );
    case "task.updated":
      return `edited ${(d.fields as string[] | undefined)?.join(", ") ?? "the task"}`;
    case "task.assigned":
      return `assigned it to ${String(d.toName ?? people[String(d.to)]?.name ?? "someone")}`;
    case "task.collaborators_changed":
      return "changed collaborators";
    case "task.cancelled":
      return "cancelled the task";
    case "checklist.ticked":
      return <>ticked “{String(d.text ?? "an item")}”</>;
    case "task.spilled":
      return `spilled it over ${String(d.from)} → ${String(d.to)} (${SPILL_REASON_LABEL[d.reason as keyof typeof SPILL_REASON_LABEL] ?? String(d.reason)})`;
    case "task.rescheduled":
      return `rescheduled it ${String(d.from)} → ${String(d.to)}`;
    case "task.split":
      return `split it — new task ${String(d.newCode)}`;
    case "task.flagged_spilled":
      return `flagged it as spilled over from ${String(d.month)}`;
    case "checklist.skipped":
      return <>skipped “{String(d.text ?? "an item")}”</>;
    case "checklist.pulled_latest":
      return `pulled the latest SOP (${String(d.added)} new, ${String(d.changed)} changed, ${String(d.removed)} removed)`;
    case "checklist.unticked":
      return <>unticked “{String(d.text ?? "an item")}”</>;
    case "comment.created":
      return "commented";
    case "file.added":
      return "added a link";
    case "file.removed":
      return "removed a link";
    default:
      return a.action;
  }
}

function Section({
  icon: Icon,
  title,
  children,
  aside,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-fg-muted flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
          <Icon className="size-3.5" /> {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-fg-subtle text-[11px]">{label}</dt>
      <dd className="mt-0.5 text-sm break-words">{children}</dd>
    </div>
  );
}

/** Task detail used both in the side panel and the full page (PLAN §7.8). */
export function TaskDetailView({
  detail,
  fullPage = false,
}: {
  detail: TaskDetail;
  fullPage?: boolean;
}) {
  const { task: t, perms, peopleById } = detail;
  const today = todayKey();
  const nameOf = (id: string | null) => (id ? (peopleById[id]?.name ?? "Someone") : "System");
  const rows: ChecklistRow[] = t.checklist.map((c) => ({
    id: c.id,
    text: c.textSnapshot,
    kind: c.sopKind,
    phase: c.phase,
    skippedReason: c.skippedReason,
    required: c.isRequired,
    helpUrl: c.helpUrl,
    checked: !!c.checkedAt,
    failed: c.failedInReview,
    meta: c.checkedAt
      ? `${c.checkedBy?.name.split(" ")[0] ?? "Someone"} · ${formatDateTime(c.checkedAt)}`
      : null,
  }));
  const canTick = perms.work && (t.status === "IN_PROGRESS" || t.status === "REVISION");
  const inInternalReview = t.status === "IN_REVIEW" && t.reviewStage === "INTERNAL";
  const failOptions = t.checklist.map((c) => ({
    id: c.id,
    text: c.textSnapshot,
    kind: c.sopKind,
    phase: c.phase,
  }));
  const rounds = groupFailures(detail.failures);
  const activePeople = detail.activePeople.map((p) => ({ id: p.id, name: p.name }));

  return (
    <article className="space-y-6" data-testid="task-detail">
      {/* Header */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <TaskCode code={t.code} className="text-accent text-xs" />
          {t.kind === "ADHOC" && (
            <Badge tone="violet">
              <Zap /> Ad-hoc
            </Badge>
          )}
          {t.spilloverCount > 0 && (
            <Badge tone="warning">
              <CornerDownRight /> Spilled ×{t.spilloverCount}
            </Badge>
          )}
          {t.cancelledAt && <Badge tone="danger">Cancelled</Badge>}
          <StatusPill
            status={t.status}
            detail={
              t.status === "IN_REVIEW"
                ? t.reviewStage === "CLIENT"
                  ? "Client"
                  : "Internal"
                : t.status === "REVISION"
                  ? t.revisionSource === "CLIENT"
                    ? "Client"
                    : "Internal"
                  : null
            }
          />
          {!fullPage && (
            <Link
              href={`/tasks/${t.code}`}
              className="text-fg-subtle hover:text-fg ml-auto inline-flex items-center gap-1 text-xs"
            >
              <Maximize2 className="size-3.5" /> Full page
            </Link>
          )}
        </div>
        <h2 className={cn("font-semibold tracking-tight", fullPage ? "text-2xl" : "text-lg")}>
          {t.title}
        </h2>
        <TaskAdminControls
          task={{
            id: t.id,
            topic: t.topic,
            platform: t.platform,
            priority: t.priority,
            dueDate: t.dueDate,
            dueTime: t.dueTime,
            publishDate: t.publishDate,
            requiresPublishing: t.requiresPublishing,
            brief: t.brief,
            assigneeId: t.assigneeId,
            collaboratorIds: t.collaborators.map((c) => c.userId),
            code: t.code,
            open: !t.cancelledAt && !["PUBLISHED", "COMPLETED"].includes(t.status),
          }}
          people={activePeople}
          perms={{
            spillover: perms.spillover && !t.cancelledAt,
            split: perms.split && !t.cancelledAt,
            edit: perms.edit && !t.cancelledAt,
            assign: perms.assign && !t.cancelledAt,
            cancel: perms.cancel && !t.cancelledAt,
          }}
        />
      </header>

      {t.cancelledAt ? (
        <p className="border-danger/30 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm">
          Cancelled {formatDateTime(t.cancelledAt)}: {t.cancelReason}
        </p>
      ) : (
        <NextStepBar
          taskId={t.id}
          status={t.status}
          transitions={detail.transitions}
          waitingOn={waitingOn(detail)}
          failOptions={perms.reviewInternal ? failOptions : []}
        />
      )}

      {detail.sopDiff && !t.cancelledAt && (
        <SopUpdatedBanner taskId={t.id} diff={detail.sopDiff} canPull={perms.pullLatest} />
      )}

      {detail.instructions.length > 0 && (
        <section
          className="border-warning/30 bg-warning/[0.06] rounded-xl border p-4"
          data-testid="task-client-instructions"
        >
          <h3 className="text-warning mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
            <ShieldAlert className="size-3.5" /> {t.client.name} instructions — always follow
          </h3>
          <ul className="space-y-1">
            {detail.instructions.flatMap((sop) =>
              sop.items.map((i) => (
                <li key={i.id} className="flex items-start gap-2 text-sm">
                  <span className="bg-warning mt-2 size-1.5 shrink-0 rounded-full" /> {i.text}
                </li>
              )),
            )}
          </ul>
        </section>
      )}

      {t.status === "ON_HOLD" && t.onHoldReason && (
        <p className="border-status-hold/30 bg-status-hold/10 text-fg flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
          <CircleAlert className="text-status-hold mt-0.5 size-4 shrink-0" /> On hold:{" "}
          {t.onHoldReason}
        </p>
      )}

      {/* Facts */}
      <dl className="border-border grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border p-4 sm:grid-cols-3">
        <Meta label="Client">
          <Link href={`/clients/${t.client.code}`} className="hover:text-accent">
            {t.client.name}{" "}
            <span className="text-fg-subtle font-mono text-xs">{t.client.code}</span>
          </Link>
        </Meta>
        <Meta label="Type">{t.type.name}</Meta>
        <Meta label="Platform">
          {t.platform ? (
            <span className="inline-flex items-center gap-1.5">
              <PlatformIcon platform={t.platform} /> {PLATFORM_LABELS[t.platform]}
            </span>
          ) : (
            "—"
          )}
        </Meta>
        <Meta label="Assignee">
          {t.assignee ? (
            <AssigneeTag user={t.assignee} />
          ) : (
            <span className="text-warning">Unassigned</span>
          )}
        </Meta>
        <Meta label="Due">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 font-mono text-xs",
              t.overdue && "text-danger",
            )}
          >
            <CalendarDays className="size-3.5" /> {formatDate(t.dueDate)}
            {t.dueTime && ` ${t.dueTime}`} · {dueLabel(t.dueDate, today)}
          </span>
        </Meta>
        <Meta label="Publish">
          {t.requiresPublishing ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-xs">
              <CalendarClock className="size-3.5" />{" "}
              {t.publishDate ? formatDate(t.publishDate) : "—"}
            </span>
          ) : (
            <span className="text-fg-subtle text-xs">Not published</span>
          )}
        </Meta>
        <Meta label="Priority">
          <span
            className={cn(
              t.priority === "URGENT" && "text-danger font-semibold",
              t.priority === "HIGH" && "text-warning",
            )}
          >
            {PRIORITY_LABEL[t.priority]}
          </span>
        </Meta>
        {t.collaborators.length > 0 && (
          <Meta label="Collaborators">
            <span className="flex -space-x-1">
              {t.collaborators.map((c) => (
                <Avatar key={c.userId} user={c.user} size="xs" />
              ))}
            </span>
          </Meta>
        )}
        {t.originalDueDate && <Meta label="Original due">{formatDate(t.originalDueDate)}</Meta>}
        {(t.spilloverCount > 0 || t.spilledFromMonth) && (
          <Meta label="Spillover">
            <span className="text-warning text-xs" title={t.spilloverNote ?? undefined}>
              {t.spilloverReason ? SPILL_REASON_LABEL[t.spilloverReason] : "Needs a new date"}
              {t.spilloverCount > 1 && ` · ×${t.spilloverCount}`}
            </span>
          </Meta>
        )}
        {t.revisionCount > 0 && <Meta label="Revisions">{t.revisionCount}</Meta>}
        {t.scheduledAt && <Meta label="Scheduled">{formatDateTime(t.scheduledAt)}</Meta>}
        {t.publishedUrl && (
          <Meta label="Live post">
            <a
              href={t.publishedUrl}
              target="_blank"
              rel="noreferrer"
              className="text-accent inline-flex items-center gap-1 hover:underline"
            >
              Open <ExternalLink className="size-3" />
            </a>
          </Meta>
        )}
        {t.kind === "ADHOC" && (
          <>
            <Meta label="Requested by">
              {t.requestedBy}{" "}
              {t.requestChannel && (
                <span className="text-fg-subtle text-xs">
                  · {REQUEST_CHANNEL_LABEL[t.requestChannel]}
                </span>
              )}
            </Meta>
            <Meta label="Billable">
              {t.isBillable ? <Badge tone="success">Billable</Badge> : "No"}
              {t.estimatedHours ? (
                <span className="text-fg-subtle ml-1 text-xs">· {t.estimatedHours}h est.</span>
              ) : null}
            </Meta>
          </>
        )}
      </dl>

      {t.kind === "ADHOC" && t.adhocReason && (
        <p className="text-fg-muted text-sm">
          <span className="text-fg-subtle text-xs">Why it&apos;s outside the plan: </span>
          {t.adhocReason}
        </p>
      )}

      <Section icon={FolderOpen} title="Brief">
        <p className="text-sm whitespace-pre-wrap">{t.brief}</p>
      </Section>

      {(t.requiresPublishing || t.caption) && (
        <Section icon={MessageSquare} title="Caption & hashtags">
          <CaptionEditor
            taskId={t.id}
            caption={t.caption}
            hashtags={t.hashtags}
            canEdit={(perms.work || perms.edit) && !t.cancelledAt}
          />
        </Section>
      )}

      {rounds.length > 0 && (
        <Section icon={RotateCcw} title={`Revision history (${t.revisionCount})`}>
          <ol className="space-y-2" data-testid="failure-history">
            {rounds.map((r) => (
              <li
                key={r.at.toISOString()}
                className="border-border rounded-lg border px-3 py-2 text-sm"
              >
                <p className="text-fg-subtle text-[11px]">
                  <span className="font-mono">{formatDateTime(r.at)}</span> · {nameOf(r.reviewerId)}
                </p>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {r.items.map((text) => (
                    <li
                      key={text}
                      className="bg-danger/10 text-danger border-danger/25 rounded-md border px-1.5 py-0.5 text-xs"
                    >
                      {text}
                    </li>
                  ))}
                </ul>
                {r.note && <p className="text-fg-muted mt-1 text-xs">“{r.note}”</p>}
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section icon={ListChecks} title="Checklist">
        {rows.length ? (
          <Checklist
            taskId={t.id}
            items={rows}
            canTick={canTick && !t.cancelledAt}
            canReview={perms.reviewInternal && inInternalReview && !t.cancelledAt}
            showReview={
              perms.reviewInternal || t.checklist.some((c) => c.phase === "REVIEW" && !!c.checkedAt)
            }
            hint={
              t.status === "TODO"
                ? "Start the task to tick items"
                : !perms.work
                  ? "Only the assignee ticks items"
                  : null
            }
          />
        ) : (
          <p className="text-fg-subtle text-xs">
            {t.status === "TODO"
              ? "The SOP + client-instruction checklist is built when work starts."
              : "No SOP items apply to this task."}
          </p>
        )}
      </Section>

      <Section
        icon={Paperclip}
        title="Files & links"
        aside={
          t.client.driveFolderUrl ? (
            <a
              href={t.client.driveFolderUrl}
              target="_blank"
              rel="noreferrer"
              className="text-accent inline-flex items-center gap-1 text-xs hover:underline"
            >
              Client Drive <ExternalLink className="size-3" />
            </a>
          ) : undefined
        }
      >
        <FileLinks taskId={t.id} files={t.files} canAttach={perms.attach && !t.cancelledAt} />
      </Section>

      <Section icon={MessageSquare} title={`Comments (${t.comments.length})`}>
        <div className="space-y-3">
          {t.comments.map((c) => {
            const author = peopleById[c.authorId];
            return (
              <div key={c.id} className="flex gap-3">
                {author ? (
                  <Avatar user={author} size="sm" />
                ) : (
                  <span className="bg-surface-strong size-7 rounded-full" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs">
                    <span className="font-medium" style={{ color: author?.colour }}>
                      {author?.name ??
                        (c.authorType === "AGENT"
                          ? `🤖 ${detail.agentsById[c.authorId] ?? "Agent"}`
                          : "System")}
                    </span>{" "}
                    <span className="text-fg-subtle font-mono">{formatDateTime(c.createdAt)}</span>
                  </p>
                  <CommentBody body={c.body} />
                </div>
              </div>
            );
          })}
          {perms.comment && !t.cancelledAt && <CommentBox taskId={t.id} people={activePeople} />}
        </div>
      </Section>

      <Section icon={History} title="Activity">
        <ol className="border-border relative space-y-3 border-l pl-4">
          {detail.activity.map((a) => (
            <li key={a.id} className="text-sm">
              <span className="bg-border-strong absolute -left-[3px] mt-1.5 size-1.5 rounded-full" />
              <p className="text-fg-muted">
                <span className="text-fg font-medium">
                  {a.actorType === "USER"
                    ? nameOf(a.actorId)
                    : a.actorType === "AGENT"
                      ? `🤖 ${detail.agentsById[a.actorId ?? ""] ?? "Agent"}`
                      : "System"}
                </span>{" "}
                {activityText(a, peopleById)}
              </p>
              {a.note && (
                <p className="text-fg bg-surface-strong mt-0.5 rounded-md px-2 py-1 text-xs">
                  “{a.note}”
                </p>
              )}
              <p className="text-fg-subtle font-mono text-[10px]">{formatDateTime(a.createdAt)}</p>
            </li>
          ))}
        </ol>
      </Section>
    </article>
  );
}

/** Failures recorded in the same review action form one "round". */
function groupFailures(failures: TaskDetail["failures"]) {
  const rounds: { at: Date; reviewerId: string | null; note: string | null; items: string[] }[] =
    [];
  for (const f of failures) {
    const last = rounds.at(-1);
    if (
      last &&
      Math.abs(last.at.getTime() - f.createdAt.getTime()) < 5_000 &&
      last.reviewerId === f.reviewerId
    )
      last.items.push(f.text);
    else rounds.push({ at: f.createdAt, reviewerId: f.reviewerId, note: f.note, items: [f.text] });
  }
  return rounds;
}
