"use client";

import { useState, useTransition } from "react";
import { KeyRound, Loader2, Pencil, UserPlus } from "lucide-react";
import type { Role } from "@/generated/prisma/enums";
import type { ActionResult } from "@/server/action";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ROLE_LABELS } from "@/server/auth/permissions";
import { formatDateTime } from "@/lib/date";
import {
  createUserAction,
  resetPasswordAction,
  updateTaskTypeAction,
  updateUserAction,
} from "./actions";
import { saveHealthConfigAction } from "../insight/actions";

type UserRow = {
  id: string;
  name: string;
  email: string;
  title: string | null;
  roles: Role[];
  colour: string;
  avatarUrl: string | null;
  dailyTaskLimit: number;
  isActive: boolean;
  lastLoginAt: Date | null;
};

const ROLES = Object.keys(ROLE_LABELS) as Role[];

function useRun() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<ActionResult<T>>) =>
    new Promise<ActionResult<T>>((resolve) =>
      start(async () => {
        const r = await fn();
        if (r.ok && r.message) toast({ title: r.message });
        if (!r.ok && !r.fieldErrors) toast({ title: r.error, tone: "error" });
        resolve(r);
      }),
    );
  return { run, pending };
}

export function UsersTable({ users, meId }: { users: UserRow[]; meId: string }) {
  const { run, pending } = useRun();
  const [editing, setEditing] = useState<(Partial<UserRow> & { password?: string }) | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [pw, setPw] = useState("");
  const [fe, setFe] = useState<Record<string, string>>({});
  const isNew = editing && !editing.id;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const res = isNew
      ? await run(() => createUserAction({ ...editing, roles: editing.roles ?? [] }))
      : await run(() => updateUserAction({ ...editing, userId: editing.id }));
    if (res.ok) setEditing(null);
    else setFe(res.fieldErrors ?? {});
  };
  const doReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetting) return;
    const res = await run(() => resetPasswordAction({ userId: resetting.id, password: pw }));
    if (res.ok) {
      setResetting(null);
      setPw("");
    } else setFe(res.fieldErrors ?? {});
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button
          size="sm"
          onClick={() => {
            setFe({});
            setEditing({
              roles: ["TEAM_MEMBER"],
              colour: "#22d3ee",
              dailyTaskLimit: 6,
              isActive: true,
            });
          }}
        >
          <UserPlus /> Add person
        </Button>
      </div>
      <div className="border-border divide-border divide-y rounded-xl border">
        {users.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar user={u} size="md" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-medium">
                <span style={{ color: u.colour }}>{u.name}</span>
                {!u.isActive && <Badge tone="danger">Inactive</Badge>}
                {u.id === meId && <Badge>You</Badge>}
              </p>
              <p className="text-fg-subtle truncate text-xs">
                {u.email} · {u.roles.map((r) => ROLE_LABELS[r]).join(", ")} · limit{" "}
                {u.dailyTaskLimit}/day
                {u.lastLoginAt && ` · last in ${formatDateTime(new Date(u.lastLoginAt))}`}
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFe({});
                setEditing(u);
              }}
            >
              <Pencil /> Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFe({});
                setPw("");
                setResetting(u);
              }}
            >
              <KeyRound /> Reset password
            </Button>
          </div>
        ))}
      </div>

      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title={isNew ? "Add a person" : `Edit ${editing?.name ?? ""}`}
        className="max-w-lg"
      >
        {editing && (
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="u-name">Name</Label>
              <Input
                id="u-name"
                value={editing.name ?? ""}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                aria-invalid={!!fe.name}
              />
              <FieldError>{fe.name}</FieldError>
            </div>
            <div>
              <Label htmlFor="u-email">Email</Label>
              <Input
                id="u-email"
                type="email"
                disabled={!isNew}
                value={editing.email ?? ""}
                onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                aria-invalid={!!fe.email}
              />
              <FieldError>{fe.email}</FieldError>
            </div>
            <div>
              <Label htmlFor="u-title">Title</Label>
              <Input
                id="u-title"
                value={editing.title ?? ""}
                placeholder="Video Editor"
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              />
            </div>
            <div className="flex gap-3">
              <div className="flex-1">
                <Label htmlFor="u-colour">Colour</Label>
                <Input
                  id="u-colour"
                  type="color"
                  className="h-10 p-1"
                  value={editing.colour ?? "#22d3ee"}
                  onChange={(e) => setEditing({ ...editing, colour: e.target.value })}
                />
              </div>
              <div className="w-24">
                <Label htmlFor="u-limit">Daily limit</Label>
                <Input
                  id="u-limit"
                  type="number"
                  min={1}
                  max={40}
                  value={editing.dailyTaskLimit ?? 6}
                  onChange={(e) =>
                    setEditing({ ...editing, dailyTaskLimit: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <fieldset className="sm:col-span-2">
              <legend className="text-fg-muted mb-1.5 text-xs font-medium">Roles</legend>
              <div className="flex flex-wrap gap-3">
                {ROLES.map((r) => (
                  <label key={r} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="accent-[var(--accent)]"
                      checked={editing.roles?.includes(r) ?? false}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          roles: e.target.checked
                            ? [...(editing.roles ?? []), r]
                            : (editing.roles ?? []).filter((x) => x !== r),
                        })
                      }
                    />
                    {ROLE_LABELS[r]}
                  </label>
                ))}
              </div>
              <FieldError>{fe.roles}</FieldError>
            </fieldset>
            {isNew ? (
              <div className="sm:col-span-2">
                <Label htmlFor="u-pw">Temporary password</Label>
                <Input
                  id="u-pw"
                  type="text"
                  autoComplete="off"
                  value={editing.password ?? ""}
                  onChange={(e) => setEditing({ ...editing, password: e.target.value })}
                  aria-invalid={!!fe.password}
                />
                <FieldError>{fe.password}</FieldError>
                <p className="text-fg-subtle mt-1 text-xs">
                  Share it privately; they can change it under their account.
                </p>
              </div>
            ) : (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input
                  type="checkbox"
                  className="accent-[var(--accent)]"
                  checked={editing.isActive ?? true}
                  onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
                />
                Active (can sign in and be assigned)
              </label>
            )}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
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
        open={!!resetting}
        onClose={() => setResetting(null)}
        title={`Reset password for ${resetting?.name ?? ""}`}
      >
        <form onSubmit={doReset} className="space-y-3">
          <div>
            <Label htmlFor="r-pw">New password</Label>
            <Input
              id="r-pw"
              type="text"
              autoComplete="off"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              aria-invalid={!!fe.password}
            />
            <FieldError>{fe.password}</FieldError>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setResetting(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Reset
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

type TypeRow = {
  code: string;
  name: string;
  defaultRequiresPublishing: boolean;
  isSocial: boolean;
  isActive: boolean;
};

export function TaskTypesTable({ types }: { types: TypeRow[] }) {
  const { run, pending } = useRun();
  const [rows, setRows] = useState(types);
  const dirty = (r: TypeRow) =>
    JSON.stringify(r) !== JSON.stringify(types.find((t) => t.code === r.code));
  const set = (code: string, patch: Partial<TypeRow>) =>
    setRows((rs) => rs.map((r) => (r.code === code ? { ...r, ...patch } : r)));
  return (
    <div className="border-border overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-fg-subtle border-border border-b text-left text-[11px] uppercase">
            <th className="px-4 py-2 font-medium">Code</th>
            <th className="px-2 py-2 font-medium">Name</th>
            <th className="px-2 py-2 text-center font-medium">Social (platform required)</th>
            <th className="px-2 py-2 text-center font-medium">Published by default</th>
            <th className="px-2 py-2 text-center font-medium">Active</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.code} className="border-border border-b last:border-0">
              <td className="text-accent px-4 py-2 font-mono">{r.code}</td>
              <td className="px-2 py-1.5">
                <Input
                  aria-label={`${r.code} name`}
                  className="h-8"
                  value={r.name}
                  onChange={(e) => set(r.code, { name: e.target.value })}
                />
              </td>
              {(["isSocial", "defaultRequiresPublishing", "isActive"] as const).map((k) => (
                <td key={k} className="px-2 py-2 text-center">
                  <input
                    type="checkbox"
                    aria-label={`${r.code} ${k}`}
                    className="accent-[var(--accent)]"
                    checked={r[k]}
                    onChange={(e) => set(r.code, { [k]: e.target.checked })}
                  />
                </td>
              ))}
              <td className="px-2 py-2 text-right">
                {dirty(r) && (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => run(() => updateTaskTypeAction(r))}
                  >
                    Save
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-fg-subtle border-border border-t px-4 py-2 text-xs">
        Codes are permanent: they&apos;re part of every task code.{" "}
        <span className="font-mono">AH</span> is reserved for ad-hoc tasks.
      </p>
    </div>
  );
}

const WEIGHT_LABELS: Record<string, string> = {
  onTime: "On-time delivery",
  completion: "Deliverables vs plan",
  overdue: "Overdue tasks",
  revisionRate: "Client revision rate",
  approvalTurnaround: "Client approval turnaround",
  spillovers: "Spillovers",
  manualRating: "PM relationship rating",
};

export function HealthSettingsForm({
  weights,
  thresholds,
}: {
  weights: Record<string, number>;
  thresholds: { green: number; amber: number };
}) {
  const { run, pending } = useRun();
  const [w, setW] = useState<Record<string, number>>(weights);
  const [t, setT] = useState(thresholds);
  const total = Object.values(w).reduce((a, b) => a + (Number(b) || 0), 0);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => saveHealthConfigAction({ weights: w, thresholds: t }));
      }}
      className="space-y-4"
      data-testid="health-settings"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.keys(WEIGHT_LABELS).map((k) => (
          <label key={k} className="flex items-center justify-between gap-3 text-sm">
            <span className="text-fg-muted">{WEIGHT_LABELS[k]}</span>
            <span className="flex items-center gap-2">
              <Input
                aria-label={`${WEIGHT_LABELS[k]} weight`}
                type="number"
                min={0}
                max={100}
                className="h-8 w-20 text-right"
                value={w[k] ?? 0}
                onChange={(e) => setW({ ...w, [k]: Number(e.target.value) })}
              />
              <span className="text-fg-subtle tabular w-10 font-mono text-xs">
                {total ? Math.round(((w[k] ?? 0) / total) * 100) : 0}%
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Label htmlFor="h-green">Green from</Label>
          <Input
            id="h-green"
            type="number"
            className="h-9 w-24"
            value={t.green}
            onChange={(e) => setT({ ...t, green: Number(e.target.value) })}
          />
        </div>
        <div>
          <Label htmlFor="h-amber">Amber from</Label>
          <Input
            id="h-amber"
            type="number"
            className="h-9 w-24"
            value={t.amber}
            onChange={(e) => setT({ ...t, amber: Number(e.target.value) })}
          />
        </div>
        <p className="text-fg-subtle flex-1 text-xs">
          Weights are relative (shown as share of {total}). Below amber is red. Saving recalculates
          this month for every client.
        </p>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Save health settings
        </Button>
      </div>
    </form>
  );
}
