"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { CornerDownRight, Loader2, X } from "lucide-react";
import { spillTasksAction } from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { CLIENT_CAUSED_REASONS, SPILL_REASON_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Spillover with a required reason (PLAN §6). One or many tasks. */
export function SpillDialog({
  open,
  onClose,
  taskIds,
  codes,
  defaultDate,
  fixedDate,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  taskIds: string[];
  codes?: string[];
  defaultDate?: string;
  /** From a calendar drop: the date is already chosen. */
  fixedDate?: string;
  onDone?: () => void;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"date" | "shift">(
    fixedDate ? "date" : taskIds.length > 1 ? "shift" : "date",
  );
  const [date, setDate] = useState(fixedDate ?? defaultDate ?? "");
  const [shift, setShift] = useState("7");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [fe, setFe] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await spillTasksAction({
        taskIds,
        mode,
        newDueDate: mode === "date" ? (fixedDate ?? date) : undefined,
        shiftDays: mode === "shift" ? shift : undefined,
        reason,
        note,
      });
      if (res.ok) {
        toast({ title: res.message ?? "Spilled over" });
        setFe({});
        setError(null);
        onDone?.();
        onClose();
      } else {
        setFe(res.fieldErrors ?? {});
        setError(res.fieldErrors ? null : res.error);
      }
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={taskIds.length === 1 ? "Spill over" : `Spill over ${taskIds.length} tasks`}
      description={
        codes?.length ? codes.slice(0, 6).join(", ") + (codes.length > 6 ? "…" : "") : undefined
      }
      className="max-w-lg"
    >
      <form onSubmit={submit} className="space-y-3" data-testid="spill-dialog">
        {!fixedDate && (
          <div className="flex gap-1.5">
            {(["date", "shift"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-medium",
                  mode === m
                    ? "border-accent/50 bg-accent/12 text-fg"
                    : "border-border text-fg-muted",
                )}
              >
                {m === "date" ? "Move to a date" : "Shift by days"}
              </button>
            ))}
          </div>
        )}
        {fixedDate ? (
          <p className="text-fg-muted text-sm">
            New date: <b className="text-fg font-mono">{fixedDate}</b> (publish/due move together)
          </p>
        ) : mode === "date" ? (
          <div>
            <Label htmlFor="spill-date">New due date</Label>
            <Input
              id="spill-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              aria-invalid={!!fe.newDueDate}
            />
            <FieldError>{fe.newDueDate}</FieldError>
            <p className="text-fg-subtle mt-1 text-xs">
              Publish dates move by the same number of days.
            </p>
          </div>
        ) : (
          <div>
            <Label htmlFor="spill-shift">Move every task by (days)</Label>
            <Input
              id="spill-shift"
              type="number"
              min={-60}
              max={120}
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              required
              aria-invalid={!!fe.shiftDays}
            />
            <FieldError>{fe.shiftDays}</FieldError>
          </div>
        )}
        <div>
          <Label htmlFor="spill-reason">Reason</Label>
          <Select
            id="spill-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            aria-invalid={!!fe.reason}
          >
            <option value="" disabled>
              Pick a reason
            </option>
            {Object.entries(SPILL_REASON_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
                {CLIENT_CAUSED_REASONS.has(k)
                  ? " · client-caused"
                  : k === "OTHER"
                    ? ""
                    : " · agency-caused"}
              </option>
            ))}
          </Select>
          <FieldError>{fe.reason}</FieldError>
        </div>
        <div>
          <Label htmlFor="spill-note">
            Note {reason === "OTHER" ? "(required)" : "(optional)"}
          </Label>
          <Textarea
            id="spill-note"
            className="min-h-16"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={!!fe.note}
            placeholder="Shoot moved to the 8th because the product samples are late"
          />
          <FieldError>{fe.note}</FieldError>
        </div>
        {error && <p className="text-danger text-sm">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="warning" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <CornerDownRight />} Spill over
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ── Multi-select for bulk spillover on server-rendered lists ── */

type Sel = {
  ids: Map<string, string>;
  toggle: (id: string, code: string) => void;
  clear: () => void;
};
const SelectionContext = createContext<Sel | null>(null);

export function SelectionProvider({
  children,
  enabled,
}: {
  children: React.ReactNode;
  enabled: boolean;
}) {
  const [ids, setIds] = useState<Map<string, string>>(new Map());
  const [open, setOpen] = useState(false);
  if (!enabled) return <>{children}</>;
  const toggle = (id: string, code: string) =>
    setIds((m) => {
      const n = new Map(m);
      if (n.has(id)) n.delete(id);
      else n.set(id, code);
      return n;
    });
  const clear = () => setIds(new Map());
  return (
    <SelectionContext.Provider value={{ ids, toggle, clear }}>
      {children}
      {ids.size > 0 && (
        <div
          className="glass bg-bg-elevated fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-2.5 shadow-2xl"
          data-testid="selection-bar"
        >
          <span className="text-sm">
            <b className="tabular font-mono">{ids.size}</b> selected
          </span>
          <Button size="sm" variant="warning" onClick={() => setOpen(true)}>
            <CornerDownRight /> Spill over…
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label="Clear selection"
            onClick={clear}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}
      <SpillDialog
        key={open ? "open" : "closed"}
        open={open}
        onClose={() => setOpen(false)}
        taskIds={[...ids.keys()]}
        codes={[...ids.values()]}
        onDone={clear}
      />
    </SelectionContext.Provider>
  );
}

export function SelectBox({ id, code }: { id: string; code: string }) {
  const sel = useContext(SelectionContext);
  if (!sel) return null;
  return (
    <input
      type="checkbox"
      aria-label={`Select ${code}`}
      className="accent-[var(--accent)]"
      checked={sel.ids.has(id)}
      onChange={() => sel.toggle(id, code)}
    />
  );
}
