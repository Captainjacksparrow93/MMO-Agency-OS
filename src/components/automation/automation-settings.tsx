"use client";

import { useState, useTransition } from "react";
import {
  Check,
  Copy,
  Eye,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook as WebhookIcon,
} from "lucide-react";
import {
  createAgentAction,
  deleteWebhookAction,
  revokeAgentAction,
  saveWebhookAction,
  testWebhookAction,
  webhookSecretAction,
} from "@/app/(app)/automation/actions";
import type { ActionResult } from "@/server/action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/date";
import { cn } from "@/lib/utils";

function useRun() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<ActionResult<T>>) =>
    new Promise<ActionResult<T>>((resolve) =>
      start(async () => {
        const r = await fn();
        if (r.ok && r.message)
          toast({ title: r.message, tone: r.message.startsWith("Failed") ? "error" : "success" });
        if (!r.ok && !r.fieldErrors) toast({ title: r.error, tone: "error" });
        resolve(r);
      }),
    );
  return { run, pending };
}

function CopyField({ value, testId }: { value: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code
        className="bg-surface-strong border-border flex-1 overflow-x-auto rounded-md border px-2 py-1.5 font-mono text-xs whitespace-nowrap"
        data-testid={testId}
      >
        {value}
      </code>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={async () => {
          await navigator.clipboard?.writeText(value).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check /> : <Copy />} Copy
      </Button>
    </div>
  );
}

/* ───────────────────────── webhooks ───────────────────────── */

type Hook = {
  id: string;
  name: string;
  url: string;
  events: string[];
  isActive: boolean;
  lastStatus: number | null;
  lastDeliveryAt: Date | null;
  consecutiveFailures: number;
  deliveries: {
    id: string;
    eventType: string;
    ok: boolean;
    statusCode: number | null;
    error: string | null;
    createdAt: Date;
    durationMs: number;
  }[];
};

const EVENT_PRESETS = [
  { label: "Everything", events: ["*"] },
  { label: "Notifications & digests (WhatsApp/email)", events: ["notification.*"] },
  { label: "Task changes", events: ["task.*", "checklist.*", "comment.created"] },
  { label: "Client health", events: ["client.health_changed"] },
];

export function WebhooksPanel({ hooks }: { hooks: Hook[] }) {
  const { run, pending } = useRun();
  const [edit, setEdit] = useState<Partial<Hook> | null>(null);
  const [events, setEvents] = useState("");
  const [fe, setFe] = useState<Record<string, string>>({});
  const [secret, setSecret] = useState<{ id: string; value: string } | null>(null);

  const open = (h: Partial<Hook>) => {
    setFe({});
    setEdit(h);
    setEvents((h.events ?? ["notification.*"]).join(", "));
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const res = await run(() =>
      saveWebhookAction({
        id: edit.id,
        name: edit.name ?? "",
        url: edit.url ?? "",
        isActive: edit.isActive ?? true,
        events: events.split(/[\s,]+/).filter(Boolean),
      }),
    );
    if (res.ok) {
      setEdit(null);
      if (res.data.secret) setSecret({ id: res.data.id, value: res.data.secret });
    } else setFe(res.fieldErrors ?? {});
  };

  return (
    <div className="space-y-3" data-testid="webhooks">
      <div className="flex items-center justify-between gap-3">
        <p className="text-fg-muted text-xs">
          Point these at n8n. Every delivery is signed (X-Monk-Signature) and retried until it
          succeeds.
        </p>
        <Button size="sm" onClick={() => open({ isActive: true })}>
          <Plus /> Add webhook
        </Button>
      </div>
      {hooks.length === 0 && <p className="text-fg-subtle text-sm">No webhooks yet.</p>}
      {hooks.map((h) => (
        <div key={h.id} className="border-border rounded-xl border p-3" data-testid="webhook-row">
          <div className="flex flex-wrap items-center gap-2">
            <WebhookIcon className="text-fg-subtle size-4" />
            <p className="font-medium">{h.name}</p>
            {!h.isActive && <Badge>Paused</Badge>}
            {h.consecutiveFailures > 0 && (
              <Badge tone="danger">{h.consecutiveFailures} failing</Badge>
            )}
            <span className="flex-1" />
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => run(() => testWebhookAction(h.id))}
            >
              <Send /> Send test
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={async () => {
                const r = await run(() => webhookSecretAction(h.id, false));
                if (r.ok) setSecret({ id: h.id, value: r.data.secret });
              }}
            >
              <Eye /> Secret
            </Button>
            <Button size="sm" variant="ghost" onClick={() => open(h)}>
              Edit
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="hover:text-danger size-8"
              aria-label="Remove webhook"
              disabled={pending}
              onClick={() => run(() => deleteWebhookAction(h.id))}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
          <p className="text-fg-muted mt-1 truncate font-mono text-xs">{h.url}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {h.events.map((e) => (
              <Badge key={e} tone="accent">
                {e}
              </Badge>
            ))}
          </div>
          {h.deliveries.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-[11px]" data-testid="deliveries">
              {h.deliveries.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <span
                    className={cn("size-1.5 rounded-full", d.ok ? "bg-success" : "bg-danger")}
                  />
                  <span className="text-fg-muted font-mono">{d.eventType}</span>
                  <span className={d.ok ? "text-fg-subtle" : "text-danger"}>
                    {d.ok ? `HTTP ${d.statusCode}` : (d.error ?? "failed")}
                  </span>
                  <span className="text-fg-subtle ml-auto font-mono">
                    {formatDateTime(new Date(d.createdAt))} · {d.durationMs}ms
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      <Dialog
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? "Edit webhook" : "Add webhook"}
        className="max-w-lg"
      >
        {edit && (
          <form onSubmit={save} className="space-y-3">
            <div>
              <Label htmlFor="wh-name">Name</Label>
              <Input
                id="wh-name"
                value={edit.name ?? ""}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                placeholder="n8n — WhatsApp nudges"
                aria-invalid={!!fe.name}
              />
              <FieldError>{fe.name}</FieldError>
            </div>
            <div>
              <Label htmlFor="wh-url">URL</Label>
              <Input
                id="wh-url"
                value={edit.url ?? ""}
                onChange={(e) => setEdit({ ...edit, url: e.target.value })}
                placeholder="https://n8n.example.com/webhook/monk-os"
                aria-invalid={!!fe.url}
              />
              <FieldError>{fe.url}</FieldError>
            </div>
            <div>
              <Label htmlFor="wh-events">Events (comma separated; task.* and * work)</Label>
              <Input
                id="wh-events"
                value={events}
                onChange={(e) => setEvents(e.target.value)}
                aria-invalid={!!fe.events}
              />
              <FieldError>{fe.events ?? fe["events.0"]}</FieldError>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {EVENT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="border-border text-fg-muted hover:bg-surface-hover rounded-md border px-2 py-0.5 text-[11px]"
                    onClick={() => setEvents(p.events.join(", "))}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-[var(--accent)]"
                checked={edit.isActive ?? true}
                onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })}
              />
              Active
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEdit(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />} Save
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={!!secret}
        onClose={() => setSecret(null)}
        title="Signing secret"
        description="Use it in n8n to verify X-Monk-Signature (HMAC-SHA256 of `${t}.${body}`)."
      >
        {secret && (
          <div className="space-y-3">
            <CopyField value={secret.value} testId="webhook-secret" />
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="warning"
                disabled={pending}
                onClick={async () => {
                  const r = await run(() => webhookSecretAction(secret.id, true));
                  if (r.ok) setSecret({ id: secret.id, value: r.data.secret });
                }}
              >
                <RefreshCw /> Rotate secret
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

/* ───────────────────────── API keys / agents ───────────────────────── */

type AgentRow = {
  id: string;
  name: string;
  description: string | null;
  scopes: string[];
  keyPrefix: string | null;
  isActive: boolean;
  lastUsedAt: Date | null;
  createdAt: Date;
};

const SCOPE_PRESETS: { label: string; scopes: string[] }[] = [
  {
    label: "Read only",
    scopes: ["task.view", "task.viewAll", "client.view", "sop.view", "events.read"],
  },
  {
    label: "SOP checker agent",
    scopes: ["task.view", "task.viewAll", "task.comment", "sop.view", "client.view", "events.read"],
  },
  {
    label: "Task creator (n8n)",
    scopes: ["task.view", "task.viewAll", "task.create", "client.view"],
  },
  { label: "Full task access", scopes: ["task.*", "client.view", "sop.view", "events.read"] },
];

export function AgentsPanel({ agents, scopes }: { agents: AgentRow[]; scopes: string[] }) {
  const { run, pending } = useRun();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [picked, setPicked] = useState<string[]>(SCOPE_PRESETS[0]!.scopes);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [newKey, setNewKey] = useState<string | null>(null);
  const areas = [...new Set(scopes.map((s) => s.split(".")[0]!))];

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await run(() =>
      createAgentAction({ name, description: desc || undefined, scopes: picked }),
    );
    if (r.ok) {
      setOpen(false);
      setNewKey(r.data.key);
      setName("");
      setDesc("");
    } else setFe(r.fieldErrors ?? {});
  };

  return (
    <div className="space-y-3" data-testid="agents">
      <div className="flex items-center justify-between gap-3">
        <p className="text-fg-muted text-xs">
          Agents and tools call /api/v1 with a key. Their actions are permission-checked by scope
          and logged as “Agent”.
        </p>
        <Button
          size="sm"
          onClick={() => {
            setFe({});
            setOpen(true);
          }}
        >
          <KeyRound /> New API key
        </Button>
      </div>
      {agents.length === 0 && <p className="text-fg-subtle text-sm">No API keys yet.</p>}
      {agents.map((a) => (
        <div
          key={a.id}
          className={cn(
            "border-border flex flex-wrap items-center gap-3 rounded-xl border p-3",
            !a.isActive && "opacity-60",
          )}
          data-testid="agent-row"
        >
          <KeyRound className="text-fg-subtle size-4" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">
              {a.name} {!a.isActive && <Badge tone="danger">Revoked</Badge>}
            </p>
            <p className="text-fg-subtle truncate text-[11px]">
              <span className="font-mono">{a.keyPrefix}…</span> · {a.scopes.join(", ")} ·{" "}
              {a.lastUsedAt ? `last used ${formatDateTime(new Date(a.lastUsedAt))}` : "never used"}
            </p>
          </div>
          {a.isActive && (
            <Button
              size="sm"
              variant="ghost"
              className="hover:text-danger"
              disabled={pending}
              onClick={() => run(() => revokeAgentAction(a.id))}
            >
              Revoke
            </Button>
          )}
        </div>
      ))}

      <Dialog open={open} onClose={() => setOpen(false)} title="New API key" className="max-w-xl">
        <form onSubmit={create} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="ag-name">Name</Label>
              <Input
                id="ag-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="SOP checker agent"
                aria-invalid={!!fe.name}
              />
              <FieldError>{fe.name}</FieldError>
            </div>
            <div>
              <Label htmlFor="ag-desc">What it&apos;s for (optional)</Label>
              <Input id="ag-desc" value={desc} onChange={(e) => setDesc(e.target.value)} />
            </div>
          </div>
          <div>
            <p className="text-fg-muted mb-1.5 text-xs font-medium">Presets</p>
            <div className="flex flex-wrap gap-1.5">
              {SCOPE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="border-border text-fg-muted hover:bg-surface-hover rounded-md border px-2 py-0.5 text-[11px]"
                  onClick={() => setPicked(p.scopes)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {areas.map((area) => (
              <fieldset key={area}>
                <legend className="text-fg-subtle text-[10px] font-semibold tracking-wide uppercase">
                  {area}
                </legend>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {scopes
                    .filter((s) => s.split(".")[0] === area)
                    .map((s) => (
                      <label key={s} className="flex items-center gap-1.5 font-mono text-[11px]">
                        <input
                          type="checkbox"
                          className="accent-[var(--accent)]"
                          checked={picked.includes(s)}
                          onChange={(e) =>
                            setPicked((p) =>
                              e.target.checked ? [...p, s] : p.filter((x) => x !== s),
                            )
                          }
                        />
                        {s}
                      </label>
                    ))}
                </div>
              </fieldset>
            ))}
          </div>
          <FieldError>{fe.scopes}</FieldError>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Create key
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={!!newKey}
        onClose={() => setNewKey(null)}
        title="Copy your API key"
        description="It's shown once. Store it in n8n or your agent's secrets."
      >
        {newKey && <CopyField value={newKey} testId="new-api-key" />}
      </Dialog>
    </div>
  );
}
