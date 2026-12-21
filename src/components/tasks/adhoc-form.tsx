"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Zap } from "lucide-react";
import { createAdhocTaskAction } from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import type { TaskWarning } from "@/server/domain/task/warnings";
import { PRIORITY_LABEL, REQUEST_CHANNEL_LABEL } from "@/lib/labels";

type Opt = { id: string; name: string };

/** Short form for one-off requests (PLAN §3.1). Code becomes {CLIENT}-{YYMM}-AH-{NN}. */
export function AdhocForm({
  clients,
  types,
  users,
  defaultClientId,
}: {
  clients: (Opt & { code: string })[];
  types: { code: string; name: string; isSocial: boolean; defaultRequiresPublishing: boolean }[];
  users: Opt[];
  defaultClientId?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [fe, setFe] = useState<Record<string, string>>({});
  const [warnings, setWarnings] = useState<TaskWarning[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [v, setV] = useState({
    clientId: defaultClientId ?? "",
    typeCode: "OT",
    platform: "",
    topic: "",
    assigneeId: "",
    dueDate: "",
    dueTime: "",
    publishDate: "",
    priority: "HIGH",
    requiresPublishing: types.find((t) => t.code === "OT")?.defaultRequiresPublishing ?? false,
    brief: "",
    requestedBy: "",
    requestChannel: "WHATSAPP",
    isBillable: false,
    estimatedHours: "",
    adhocReason: "",
  });
  const set = (k: keyof typeof v, val: string | boolean) => {
    setWarnings([]);
    setV((s) => {
      const n = { ...s, [k]: val };
      if (k === "typeCode")
        n.requiresPublishing =
          types.find((t) => t.code === val)?.defaultRequiresPublishing ?? false;
      return n;
    });
  };
  const type = types.find((t) => t.code === v.typeCode);

  const submit = (confirmWarnings: boolean) =>
    start(async () => {
      setError(null);
      const res = await createAdhocTaskAction({ ...v, confirmWarnings });
      if (res.ok) {
        toast({ title: res.message ?? "Ad-hoc task created" });
        router.push(`/tasks?tab=adhoc&task=${res.data.code}`);
        return;
      }
      if (res.code === "NEEDS_CONFIRMATION") {
        setWarnings((res.details as { warnings: TaskWarning[] }).warnings);
        setFe({});
        return;
      }
      setFe(res.fieldErrors ?? {});
      setError(res.error);
    });

  const text = (k: keyof typeof v, label: string, props: React.ComponentProps<"input"> = {}) => (
    <div>
      <Label htmlFor={k}>{label}</Label>
      <Input
        id={k}
        value={String(v[k])}
        onChange={(e) => set(k, e.target.value)}
        aria-invalid={!!fe[k]}
        {...props}
      />
      <FieldError>{fe[k]}</FieldError>
    </div>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
      className="space-y-5"
    >
      <Card>
        <CardHeader>
          <CardTitle>The request</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="clientId">Client *</Label>
            <Select
              id="clientId"
              value={v.clientId}
              onChange={(e) => set("clientId", e.target.value)}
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
          {text("requestedBy", "Requested by *", { placeholder: "Neha (client marketing head)" })}
          <div>
            <Label htmlFor="requestChannel">Came in via</Label>
            <Select
              id="requestChannel"
              value={v.requestChannel}
              onChange={(e) => set("requestChannel", e.target.value)}
            >
              {Object.entries(REQUEST_CHANNEL_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-end gap-4">
            <label className="flex h-10 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-[var(--accent)]"
                checked={v.isBillable}
                onChange={(e) => set("isBillable", e.target.checked)}
              />
              Billable (extra to package)
            </label>
            <div className="w-28">
              {text("estimatedHours", "Est. hours", {
                type: "number",
                min: 0.25,
                step: 0.25,
                inputMode: "decimal",
              })}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="adhocReason">Why is it outside the plan? *</Label>
            <Input
              id="adhocReason"
              value={v.adhocReason}
              onChange={(e) => set("adhocReason", e.target.value)}
              placeholder="Urgent Diwali offer post the client asked for on WhatsApp"
              aria-invalid={!!fe.adhocReason}
            />
            <FieldError>{fe.adhocReason}</FieldError>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>The work</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="typeCode">Type *</Label>
            <Select
              id="typeCode"
              value={v.typeCode}
              onChange={(e) => set("typeCode", e.target.value)}
              aria-invalid={!!fe.typeCode}
            >
              {types.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name}
                </option>
              ))}
            </Select>
            <FieldError>{fe.typeCode}</FieldError>
          </div>
          <div>
            <Label htmlFor="platform">Platform{type?.isSocial ? " *" : ""}</Label>
            <Select
              id="platform"
              value={v.platform}
              onChange={(e) => set("platform", e.target.value)}
              aria-invalid={!!fe.platform}
            >
              <option value="">—</option>
              {Object.entries(PLATFORM_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
            <FieldError>{fe.platform}</FieldError>
          </div>
          <div className="sm:col-span-2">
            {text("topic", "Topic", { placeholder: "Diwali flash sale" })}
          </div>
          <div>
            <Label htmlFor="assigneeId">Assignee *</Label>
            <Select
              id="assigneeId"
              value={v.assigneeId}
              onChange={(e) => set("assigneeId", e.target.value)}
              aria-invalid={!!fe.assigneeId}
            >
              <option value="">Pick someone</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
            <FieldError>{fe.assigneeId}</FieldError>
          </div>
          <div>
            <Label htmlFor="priority">Priority</Label>
            <Select
              id="priority"
              value={v.priority}
              onChange={(e) => set("priority", e.target.value)}
            >
              {Object.entries(PRIORITY_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </div>
          {text("dueDate", "Due date *", { type: "date" })}
          {text("dueTime", "Due time (optional)", { type: "time" })}
          <label className="text-fg-muted flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="accent-[var(--accent)]"
              checked={v.requiresPublishing}
              onChange={(e) => set("requiresPublishing", e.target.checked)}
            />
            Gets published on a platform
          </label>
          {v.requiresPublishing && text("publishDate", "Publish date *", { type: "date" })}
          <div className="sm:col-span-2">
            <Label htmlFor="brief">Brief *</Label>
            <Textarea
              id="brief"
              value={v.brief}
              onChange={(e) => set("brief", e.target.value)}
              placeholder="What exactly, references, must-haves"
              aria-invalid={!!fe.brief}
            />
            <FieldError>{fe.brief}</FieldError>
          </div>
        </CardContent>
      </Card>

      {warnings.length > 0 && (
        <div
          className="border-warning/40 bg-warning/10 space-y-2 rounded-xl border p-4"
          role="alert"
          data-testid="warnings"
        >
          <p className="text-warning flex items-center gap-2 text-sm font-medium">
            <AlertTriangle className="size-4" /> Double-check before creating
          </p>
          <ul className="text-fg-muted text-xs">
            {warnings.map((w, i) => (
              <li key={i}>· {w.message}</li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="warning"
              onClick={() => submit(true)}
              disabled={pending}
            >
              Create anyway
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setWarnings([])}>
              Let me fix it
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
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Zap />} Create ad-hoc task
        </Button>
      </div>
    </form>
  );
}
