"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, GripVertical, Link2, Loader2, Plus, Save, Trash2 } from "lucide-react";
import type { Platform } from "@/generated/prisma/enums";
import { saveSopAction } from "@/app/(app)/sops/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { cn } from "@/lib/utils";

type Item = {
  key: number;
  id?: string;
  text: string;
  isRequired: boolean;
  phase: "SUBMIT" | "REVIEW";
  helpUrl: string;
};
export type SopEditorValue = {
  sopId?: string;
  kind: "STANDARD" | "CLIENT";
  clientId?: string;
  title: string;
  taskTypes: string[];
  platforms: Platform[];
  isActive: boolean;
  items: Omit<Item, "key">[];
};

let k = 1;

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
        on
          ? "border-accent/50 bg-accent/12 text-fg"
          : "border-border text-fg-muted hover:bg-surface-hover",
      )}
    >
      {children}
    </button>
  );
}

/** Create / edit an SOP or Client Instruction set. Every save = a new version. */
export function SopEditor({
  initial,
  clients,
  types,
  readOnly,
}: {
  initial: SopEditorValue;
  clients: { id: string; code: string; name: string }[];
  types: { code: string; name: string }[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [v, setV] = useState({ ...initial, changeNote: "" });
  const [items, setItems] = useState<Item[]>(() =>
    initial.items.map((i) => ({ ...i, helpUrl: i.helpUrl ?? "", key: k++ })),
  );
  const [fe, setFe] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [linkOpen, setLinkOpen] = useState<Record<number, boolean>>({});
  const isClient = v.kind === "CLIENT";

  const toggle = <T,>(list: T[], x: T) =>
    list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
  const setItem = (key: number, patch: Partial<Item>) =>
    setItems((is) => is.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const move = (from: number, to: number) =>
    setItems((is) => {
      if (to < 0 || to >= is.length) return is;
      const next = [...is];
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it!);
      return next;
    });

  const save = () =>
    start(async () => {
      setError(null);
      const res = await saveSopAction({
        sopId: v.sopId,
        kind: v.kind,
        clientId: v.clientId || undefined,
        title: v.title,
        taskTypes: v.taskTypes,
        platforms: v.platforms,
        isActive: v.isActive,
        changeNote: v.changeNote,
        items: items.map(({ id, text, isRequired, phase, helpUrl }) => ({
          id,
          text,
          isRequired,
          phase,
          helpUrl,
        })),
      });
      if (res.ok) {
        toast({ title: res.message ?? "Saved", tone: res.data.changed ? "success" : "info" });
        setFe({});
        setV((s) => ({ ...s, changeNote: "" }));
        if (!v.sopId) router.push(`/sops/${res.data.id}`);
        return;
      }
      setFe(res.fieldErrors ?? {});
      setError(res.error);
    });

  return (
    <div className="space-y-5" data-testid="sop-editor">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{isClient ? "Client Instructions" : "Standard SOP"}</CardTitle>
            <CardDescription>
              {isClient
                ? "Rules a client gave us. They show highlighted on the client page and inside every matching task."
                : "How we do this type of work, the same for every client."}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="sop-title">Title</Label>
            <Input
              id="sop-title"
              value={v.title}
              disabled={readOnly}
              onChange={(e) => setV({ ...v, title: e.target.value })}
              placeholder={isClient ? "Biotane — Client Instructions" : "Reel SOP – Instagram"}
              aria-invalid={!!fe.title}
            />
            <FieldError>{fe.title}</FieldError>
          </div>
          {isClient && (
            <div>
              <Label htmlFor="sop-client">Client</Label>
              <Select
                id="sop-client"
                value={v.clientId ?? ""}
                disabled={readOnly || !!v.sopId}
                onChange={(e) => setV({ ...v, clientId: e.target.value })}
                aria-invalid={!!fe.clientId}
              >
                <option value="">Pick a client</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </Select>
              <FieldError>{fe.clientId}</FieldError>
            </div>
          )}
          <label className="flex items-center gap-2 self-end text-sm">
            <input
              type="checkbox"
              className="accent-[var(--accent)]"
              disabled={readOnly}
              checked={v.isActive}
              onChange={(e) => setV({ ...v, isActive: e.target.checked })}
            />
            Active (applies to new checklists)
          </label>
          <div className="sm:col-span-2">
            <p className="text-fg-muted mb-1.5 text-xs font-medium">
              Task types{" "}
              {v.taskTypes.length === 0 && (
                <span className="text-fg-subtle">· none picked = all types</span>
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {types.map((t) => (
                <Chip
                  key={t.code}
                  on={v.taskTypes.includes(t.code)}
                  onClick={() =>
                    !readOnly && setV({ ...v, taskTypes: toggle(v.taskTypes, t.code) })
                  }
                >
                  {t.name}
                </Chip>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <p className="text-fg-muted mb-1.5 text-xs font-medium">
              Platforms{" "}
              {v.platforms.length === 0 && (
                <span className="text-fg-subtle">· none picked = all platforms</span>
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(PLATFORM_LABELS) as Platform[]).map((p) => (
                <Chip
                  key={p}
                  on={v.platforms.includes(p)}
                  onClick={() => !readOnly && setV({ ...v, platforms: toggle(v.platforms, p) })}
                >
                  {PLATFORM_LABELS[p]}
                </Chip>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Checklist items</CardTitle>
            <CardDescription>
              Drag to reorder. Assignee items gate “Submit for review”; reviewer items gate internal
              approval.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {items.map((it, i) => (
            <div
              key={it.key}
              draggable={!readOnly}
              onDragStart={() => setDrag(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (drag !== null) move(drag, i);
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
              className={cn(
                "border-border bg-surface-strong/60 rounded-lg border p-2",
                drag === i && "opacity-50",
                it.phase === "REVIEW" && "border-status-review/30",
                isClient && it.phase === "SUBMIT" && "border-warning/30",
              )}
              data-testid="sop-item"
            >
              <div className="flex flex-wrap items-center gap-2">
                {!readOnly && (
                  <GripVertical
                    className="text-fg-subtle size-4 shrink-0 cursor-grab"
                    aria-hidden
                  />
                )}
                <span className="text-fg-subtle w-5 font-mono text-xs">{i + 1}</span>
                <Input
                  aria-label={`Item ${i + 1} text`}
                  value={it.text}
                  disabled={readOnly}
                  onChange={(e) => setItem(it.key, { text: e.target.value })}
                  className="h-9 min-w-48 flex-1"
                  aria-invalid={!!fe[`items.${i}.text`]}
                  placeholder="Exported in 1080×1920"
                />
                <Select
                  aria-label={`Item ${i + 1} who`}
                  value={it.phase}
                  disabled={readOnly}
                  onChange={(e) => setItem(it.key, { phase: e.target.value as Item["phase"] })}
                  wrapperClassName="w-36"
                  className="h-9 text-xs"
                >
                  <option value="SUBMIT">Assignee</option>
                  <option value="REVIEW">Reviewer</option>
                </Select>
                <label className="text-fg-muted flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    className="accent-[var(--accent)]"
                    disabled={readOnly}
                    checked={it.isRequired}
                    onChange={(e) => setItem(it.key, { isRequired: e.target.checked })}
                  />
                  Required
                </label>
                {!readOnly && (
                  <div className="flex">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      aria-label="Help link"
                      onClick={() => setLinkOpen((o) => ({ ...o, [it.key]: !o[it.key] }))}
                    >
                      <Link2 className={cn("size-3.5", it.helpUrl && "text-accent")} />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      aria-label="Move up"
                      disabled={i === 0}
                      onClick={() => move(i, i - 1)}
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      aria-label="Move down"
                      disabled={i === items.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="hover:text-danger size-8"
                      aria-label={`Remove item ${i + 1}`}
                      disabled={items.length === 1}
                      onClick={() => setItems((is) => is.filter((x) => x.key !== it.key))}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                )}
              </div>
              {(linkOpen[it.key] || (readOnly && it.helpUrl)) && (
                <div className="mt-2 pl-11">
                  <Input
                    aria-label={`Item ${i + 1} help link`}
                    value={it.helpUrl}
                    disabled={readOnly}
                    onChange={(e) => setItem(it.key, { helpUrl: e.target.value })}
                    placeholder="https://… good example / how-to"
                    className="h-8 text-xs"
                    aria-invalid={!!fe[`items.${i}.helpUrl`]}
                  />
                </div>
              )}
              <FieldError>{fe[`items.${i}.text`] ?? fe[`items.${i}.helpUrl`]}</FieldError>
            </div>
          ))}
          {!readOnly && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setItems((is) => [
                  ...is,
                  { key: k++, text: "", isRequired: true, phase: "SUBMIT", helpUrl: "" },
                ])
              }
            >
              <Plus /> Add item
            </Button>
          )}
          <FieldError>{fe.items}</FieldError>
        </CardContent>
      </Card>

      {!readOnly && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-64 flex-1">
            <Label htmlFor="change-note">Change note (optional)</Label>
            <Input
              id="change-note"
              value={v.changeNote}
              onChange={(e) => setV({ ...v, changeNote: e.target.value })}
              placeholder="Client asked for the disclaimer on every caption"
            />
          </div>
          <Button onClick={save} disabled={pending} data-testid="save-sop">
            {pending ? <Loader2 className="animate-spin" /> : <Save />}{" "}
            {v.sopId ? "Save new version" : "Create"}
          </Button>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="border-danger/30 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {error}
        </p>
      )}
    </div>
  );
}
