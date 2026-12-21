"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookmarkPlus,
  CopyPlus,
  ClipboardPaste,
  Copy,
  Loader2,
  Plus,
  Save,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  copyLastMonthRowsAction,
  createTasksAction,
  planRowsAction,
  saveTemplateAction,
} from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { emptyRow, parseSheetPaste, ROW_COLUMNS, type DraftRow } from "@/server/domain/task/rows";
import type { TaskWarning } from "@/server/domain/task/warnings";
import { PRIORITY_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

type Row = DraftRow & { key: number };
type TypeOpt = {
  code: string;
  name: string;
  isSocial: boolean;
  defaultRequiresPublishing: boolean;
};
type UserOpt = { id: string; name: string; email: string };

let nextKey = 1;
const withKey = (r: DraftRow): Row => ({ ...r, key: nextKey++ });

const cell =
  "h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-[13px] text-fg outline-none hover:border-border focus:border-accent/60 focus:bg-bg-elevated aria-[invalid=true]:border-danger/60 aria-[invalid=true]:bg-danger/[0.06]";

const COLUMN_LABELS: Record<(typeof ROW_COLUMNS)[number], string> = {
  typeCode: "Type",
  platform: "Platform",
  topic: "Topic",
  assigneeId: "Assignee",
  dueDate: "Due",
  publishDate: "Publish",
  priority: "Priority",
  brief: "Brief",
};

export function BulkTaskTable({
  client,
  types,
  users,
  today,
  defaultMonth,
  templates = [],
  autoGenerate = false,
}: {
  client: { id: string; code: string; name: string };
  types: TypeOpt[];
  users: UserOpt[];
  today: string;
  /** Month used by "Generate from plan" / "Copy last month" (YYYY-MM). */
  defaultMonth: string;
  templates?: { id: string; name: string; rows: unknown }[];
  /** Arrived from the Deliverables tab: load the plan rows straight away. */
  autoGenerate?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>(() => [
    withKey(emptyRow()),
    withKey(emptyRow()),
    withKey(emptyRow()),
  ]);
  const [rowErrors, setRowErrors] = useState<Record<number, Record<string, string>>>({});
  const [warnings, setWarnings] = useState<TaskWarning[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pending, start] = useTransition();
  const ctx = useMemo(() => ({ types, users, today }), [types, users, today]);
  const [month, setMonth] = useState(defaultMonth);
  const [note, setNote] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [loading, setLoading] = useState<string | null>(null);

  const addRows = (incoming: DraftRow[], label: string) => {
    if (!incoming.length) return;
    setRows((rs) => {
      const kept = rs.filter((r) => r.typeCode || r.topic || r.brief || r.assigneeId || r.dueDate);
      return [...kept, ...incoming.map(withKey)];
    });
    setRowErrors({});
    setWarnings([]);
    setProblems([]);
    toast({ title: `${label}: ${incoming.length} row${incoming.length === 1 ? "" : "s"} added` });
  };
  const loadRows = async (kind: "plan" | "copy") => {
    setLoading(kind);
    const res = await (kind === "plan" ? planRowsAction : copyLastMonthRowsAction)({
      clientId: client.id,
      month,
    });
    setLoading(null);
    if (!res.ok) {
      toast({ title: res.error, tone: "error" });
      return;
    }
    setNote(res.data.note);
    addRows(res.data.rows, kind === "plan" ? "Generated from plan" : "Copied last month");
  };
  const applyTemplate = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    addRows(
      (t.rows as DraftRow[]).map((r) => ({ ...emptyRow(), ...r, dueDate: "", publishDate: "" })),
      `Template “${t.name}”`,
    );
    setNote("Template rows have no dates yet: set due and publish dates before creating.");
  };
  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await saveTemplateAction({
      clientId: client.id,
      name: templateName,
      rows: filled.map((r) => ({ ...r, key: undefined })),
    });
    if (res.ok) {
      toast({ title: res.message ?? "Template saved" });
      setSaveOpen(false);
      setTemplateName("");
    } else toast({ title: res.fieldErrors?.name ?? res.error, tone: "error" });
  };
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoGenerate && !autoRan.current) {
      autoRan.current = true;
      void loadRows("plan");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerate]);

  const filled = rows.filter((r) => r.typeCode || r.topic || r.brief || r.assigneeId || r.dueDate);

  const update = (key: number, patch: Partial<DraftRow>) => {
    setWarnings([]);
    setRows((rs) =>
      rs.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...patch };
        if (patch.typeCode !== undefined) {
          const t = types.find((t) => t.code === patch.typeCode);
          if (t) next.requiresPublishing = t.defaultRequiresPublishing;
        }
        if (!next.requiresPublishing) next.publishDate = "";
        return next;
      }),
    );
  };

  const applyPaste = (text: string) => {
    const { rows: parsed, problems } = parseSheetPaste(text, ctx);
    if (!parsed.length) return false;
    setRows((rs) => {
      const kept = rs.filter((r) => r.typeCode || r.topic || r.brief || r.assigneeId || r.dueDate);
      return [...kept, ...parsed.map(withKey)];
    });
    setProblems(problems);
    setRowErrors({});
    setWarnings([]);
    toast({
      title: `Pasted ${parsed.length} row${parsed.length === 1 ? "" : "s"}`,
      tone: problems.length ? "info" : "success",
      description: problems.length ? `${problems.length} value(s) need fixing` : undefined,
    });
    return true;
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trim())) return; // ordinary single-cell paste
    e.preventDefault();
    applyPaste(text);
  };

  const submit = (confirmWarnings = false) =>
    start(async () => {
      setError(null);
      // Indexes sent to the server = positions in `filled`, map back to row keys.
      const res = await createTasksAction({
        clientId: client.id,
        confirmWarnings,
        rows: filled.map((r) => ({ ...r, key: undefined, platform: r.platform || null })),
      });
      if (res.ok) {
        toast({
          title: res.message ?? "Tasks created",
          description:
            res.data.codes.slice(0, 4).join(", ") + (res.data.codes.length > 4 ? "…" : ""),
        });
        router.push(`/clients/${client.code}?tab=tasks`);
        return;
      }
      if (res.code === "NEEDS_CONFIRMATION") {
        setWarnings((res.details as { warnings: TaskWarning[] }).warnings);
        setRowErrors({});
        return;
      }
      if (
        res.code === "VALIDATION" &&
        res.details &&
        typeof res.details === "object" &&
        "rowErrors" in res.details
      ) {
        const byIndex = (res.details as { rowErrors: Record<number, Record<string, string>> })
          .rowErrors;
        setRowErrors(
          Object.fromEntries(Object.entries(byIndex).map(([i, e]) => [filled[Number(i)]!.key, e])),
        );
      }
      setError(res.error);
    });

  const rowNumber = (key: number) => filled.findIndex((r) => r.key === key) + 1;
  const warningsFor = (key: number) => warnings.filter((w) => w.row === rowNumber(key));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setPasteOpen(true)}>
          <ClipboardPaste /> Paste from sheet
        </Button>
        <span className="bg-border mx-1 hidden h-6 w-px sm:block" />
        <input
          type="month"
          aria-label="Month to plan"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="border-border bg-bg-elevated/70 text-fg h-8 rounded-lg border px-2 text-xs"
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => loadRows("plan")}
          disabled={!!loading}
          data-testid="generate-from-plan"
        >
          {loading === "plan" ? <Loader2 className="animate-spin" /> : <Wand2 />} Generate from plan
        </Button>
        <Button variant="ghost" size="sm" onClick={() => loadRows("copy")} disabled={!!loading}>
          {loading === "copy" ? <Loader2 className="animate-spin" /> : <CopyPlus />} Copy last month
        </Button>
        {templates.length > 0 && (
          <select
            aria-label="Apply template"
            className="border-border bg-bg-elevated/70 text-fg-muted h-8 rounded-lg border px-2 text-xs"
            value=""
            onChange={(e) => applyTemplate(e.target.value)}
          >
            <option value="">Apply template…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setSaveOpen(true)}
          disabled={!filled.length}
        >
          <BookmarkPlus /> Save as template
        </Button>
        <p className="text-fg-subtle w-full text-xs">
          Tip: copy rows in Google Sheets/Excel and press Ctrl/⌘+V anywhere in the table. Column
          order:{" "}
          <span className="font-mono">{ROW_COLUMNS.map((c) => COLUMN_LABELS[c]).join(" · ")}</span>.
          Dates like 15/01/2027 or 15 Jan work.
        </p>
      </div>

      {note && (
        <p
          className="border-accent/30 bg-accent/[0.07] rounded-lg border px-3 py-2 text-xs"
          data-testid="rows-note"
        >
          {note}
        </p>
      )}

      {problems.length > 0 && (
        <div className="border-warning/30 bg-warning/10 rounded-lg border px-3 py-2 text-xs">
          <p className="text-warning font-medium">
            Some pasted values weren&apos;t recognised. They&apos;re left blank:
          </p>
          <ul className="text-fg-muted mt-1 list-inside list-disc">
            {problems.slice(0, 8).map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <Card className="overflow-x-auto" onPaste={onPaste}>
        <table className="w-full min-w-[1280px] border-collapse text-sm" data-testid="bulk-table">
          <thead>
            <tr className="text-fg-subtle border-border border-b text-left text-[11px] tracking-wide uppercase">
              <th className="w-8 px-2 py-2.5 font-medium">#</th>
              <th className="w-32 px-1 py-2.5 font-medium">Type *</th>
              <th className="w-36 px-1 py-2.5 font-medium">Platform</th>
              <th className="min-w-48 px-1 py-2.5 font-medium">Topic</th>
              <th className="w-36 px-1 py-2.5 font-medium">Assignee *</th>
              <th className="w-36 px-1 py-2.5 font-medium">Due *</th>
              <th className="w-12 px-1 py-2.5 text-center font-medium" title="Gets published">
                Pub?
              </th>
              <th className="w-36 px-1 py-2.5 font-medium">Publish</th>
              <th className="w-28 px-1 py-2.5 font-medium">Priority</th>
              <th className="min-w-56 px-1 py-2.5 font-medium">Brief *</th>
              <th className="w-16" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const e = rowErrors[r.key] ?? {};
              const w = warningsFor(r.key);
              const type = types.find((t) => t.code === r.typeCode);
              return (
                <tr
                  key={r.key}
                  className={cn(
                    "border-border border-b align-top last:border-0",
                    w.length && "bg-warning/[0.04]",
                  )}
                >
                  <td className="text-fg-subtle px-2 py-2 font-mono text-xs">
                    {i + 1}
                    {r.deliverableLineId && (
                      <span
                        className="text-accent block text-[9px]"
                        title="Fulfils a line of the deliverable plan"
                      >
                        plan
                      </span>
                    )}
                  </td>
                  <td className="px-1 py-1">
                    <select
                      aria-label={`Row ${i + 1} type`}
                      className={cell}
                      value={r.typeCode}
                      aria-invalid={!!e.typeCode}
                      title={e.typeCode}
                      onChange={(ev) => update(r.key, { typeCode: ev.target.value })}
                    >
                      <option value="">—</option>
                      {types.map((t) => (
                        <option key={t.code} value={t.code}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    <select
                      aria-label={`Row ${i + 1} platform`}
                      className={cell}
                      value={r.platform}
                      aria-invalid={!!e.platform}
                      title={e.platform}
                      onChange={(ev) =>
                        update(r.key, { platform: ev.target.value as DraftRow["platform"] })
                      }
                    >
                      <option value="">{type && !type.isSocial ? "n/a" : "—"}</option>
                      {Object.entries(PLATFORM_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    <input
                      aria-label={`Row ${i + 1} topic`}
                      className={cell}
                      value={r.topic}
                      placeholder="Winter skincare routine"
                      onChange={(ev) => update(r.key, { topic: ev.target.value })}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <select
                      aria-label={`Row ${i + 1} assignee`}
                      className={cell}
                      value={r.assigneeId}
                      aria-invalid={!!e.assigneeId}
                      title={e.assigneeId}
                      onChange={(ev) => update(r.key, { assigneeId: ev.target.value })}
                    >
                      <option value="">—</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    <input
                      aria-label={`Row ${i + 1} due date`}
                      type="date"
                      className={cell}
                      value={r.dueDate}
                      aria-invalid={!!e.dueDate}
                      title={e.dueDate}
                      onChange={(ev) => update(r.key, { dueDate: ev.target.value })}
                    />
                  </td>
                  <td className="px-1 py-1 text-center">
                    <input
                      aria-label={`Row ${i + 1} gets published`}
                      type="checkbox"
                      className="mt-2.5 accent-[var(--accent)]"
                      checked={r.requiresPublishing}
                      onChange={(ev) => update(r.key, { requiresPublishing: ev.target.checked })}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <input
                      aria-label={`Row ${i + 1} publish date`}
                      type="date"
                      className={cell}
                      value={r.publishDate}
                      disabled={!r.requiresPublishing}
                      aria-invalid={!!e.publishDate}
                      title={e.publishDate}
                      onChange={(ev) => update(r.key, { publishDate: ev.target.value })}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <select
                      aria-label={`Row ${i + 1} priority`}
                      className={cell}
                      value={r.priority}
                      onChange={(ev) =>
                        update(r.key, { priority: ev.target.value as DraftRow["priority"] })
                      }
                    >
                      {Object.entries(PRIORITY_LABEL).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    <input
                      aria-label={`Row ${i + 1} brief`}
                      className={cell}
                      value={r.brief}
                      placeholder="What to make, key message, references"
                      aria-invalid={!!e.brief}
                      title={e.brief}
                      onChange={(ev) => update(r.key, { brief: ev.target.value })}
                    />
                    {(Object.keys(e).length > 0 || w.length > 0) && (
                      <div className="space-y-0.5 px-2 pt-1 pb-1 text-[11px]">
                        {Object.values(e).map((m) => (
                          <p key={m} className="text-danger">
                            {m}
                          </p>
                        ))}
                        {w.map((x) => (
                          <p key={x.message} className="text-warning flex items-center gap-1">
                            <AlertTriangle className="size-3" /> {x.message}
                          </p>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-1 py-1">
                    <div className="flex">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        aria-label={`Duplicate row ${i + 1}`}
                        onClick={() =>
                          setRows((rs) => [
                            ...rs.slice(0, i + 1),
                            withKey({ ...r }),
                            ...rs.slice(i + 1),
                          ])
                        }
                      >
                        <Copy className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="hover:text-danger size-8"
                        aria-label={`Delete row ${i + 1}`}
                        disabled={rows.length === 1}
                        onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="border-border border-t p-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setRows((rs) => [
                ...rs,
                withKey(
                  emptyRow({
                    assigneeId: rs.at(-1)?.assigneeId ?? "",
                    priority: rs.at(-1)?.priority ?? "MEDIUM",
                  }),
                ),
              ])
            }
          >
            <Plus /> Add row
          </Button>
        </div>
      </Card>

      {warnings.length > 0 && (
        <div
          className="border-warning/40 bg-warning/10 space-y-2 rounded-xl border p-4"
          role="alert"
          data-testid="warnings"
        >
          <p className="text-warning flex items-center gap-2 text-sm font-medium">
            <AlertTriangle className="size-4" /> {warnings.length} thing
            {warnings.length === 1 ? "" : "s"} to double-check
          </p>
          <ul className="text-fg-muted space-y-0.5 text-xs">
            {warnings.map((w, i) => (
              <li key={i}>
                <span className="font-mono">Row {w.row}</span> · {w.message}
              </li>
            ))}
          </ul>
          <div className="flex gap-2 pt-1">
            <Button size="sm" variant="warning" onClick={() => submit(true)} disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Create anyway
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setWarnings([])}>
              Let me fix them
            </Button>
          </div>
        </div>
      )}

      {error && !warnings.length && (
        <p
          role="alert"
          className="border-danger/30 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-fg-muted text-sm">
          <span className="tabular font-mono">{filled.length}</span> row
          {filled.length === 1 ? "" : "s"} for <b className="text-fg">{client.name}</b> · empty rows
          are ignored
        </p>
        <Button
          onClick={() => submit(false)}
          disabled={pending || !filled.length}
          data-testid="create-tasks"
        >
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Create {filled.length || ""}{" "}
          task{filled.length === 1 ? "" : "s"}
        </Button>
      </div>

      <Dialog
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        title="Paste rows from a sheet"
        className="max-w-xl"
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="paste">
              Paste cells (tab-separated). Column order:{" "}
              {ROW_COLUMNS.map((c) => COLUMN_LABELS[c]).join(", ")}
            </Label>
            <Textarea
              id="paste"
              className="min-h-40 font-mono text-xs"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={
                "Reel\tInstagram\tWinter routine\tPranjal\t10/01/2027\t12/01/2027\tHigh\tShow the 3-step routine"
              }
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPasteOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (applyPaste(pasteText)) {
                  setPasteOpen(false);
                  setPasteText("");
                }
              }}
            >
              <ClipboardPaste /> Add rows
            </Button>
          </div>
        </div>
      </Dialog>
      <Dialog
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save rows as a template"
        description="Types, platforms, assignees, priorities and briefs are saved. Dates are not."
      >
        <form onSubmit={saveTemplate} className="space-y-3">
          <div>
            <Label htmlFor="tpl-name">Template name</Label>
            <Input
              id="tpl-name"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="Festive week burst"
              required
              minLength={2}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSaveOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">
              <BookmarkPlus /> Save template
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
