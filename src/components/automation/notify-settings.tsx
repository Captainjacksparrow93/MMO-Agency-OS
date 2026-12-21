"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { saveNotifySettingsAction } from "@/app/(app)/automation/actions";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { NotifyPrefs } from "@/server/domain/notify/rules";

const KINDS: [keyof NotifyPrefs["kinds"], string][] = [
  ["assigned", "A task is assigned to me"],
  ["mentioned", "Someone @mentions me"],
  ["revision", "Changes are requested on my task"],
  ["review", "Work is waiting for my internal review"],
  ["client_review", "Work is ready to send to the client"],
  ["spilled", "My task is moved (spillover)"],
];

export function NotifySettingsForm({
  initial,
}: {
  initial: { phone: string | null; prefs: NotifyPrefs };
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [p, setP] = useState<NotifyPrefs>(initial.prefs);
  const [fe, setFe] = useState<Record<string, string>>({});
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveNotifySettingsAction({ phone, prefs: p });
          toast({
            title: r.ok ? (r.message ?? "Saved") : r.error,
            tone: r.ok ? "success" : "error",
          });
          setFe(r.ok ? {} : (r.fieldErrors ?? {}));
        });
      }}
      className="space-y-4"
      data-testid="notify-settings"
    >
      <p className="text-fg-muted text-xs">
        In-app notifications always show under the bell. These choose what also goes to WhatsApp or
        email (sent by n8n).
      </p>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-[var(--accent)]"
            checked={p.channels.email}
            onChange={(e) => setP({ ...p, channels: { ...p.channels, email: e.target.checked } })}
          />
          Email
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-[var(--accent)]"
            checked={p.channels.whatsapp}
            onChange={(e) =>
              setP({ ...p, channels: { ...p.channels, whatsapp: e.target.checked } })
            }
          />
          WhatsApp
        </label>
      </div>
      {p.channels.whatsapp && (
        <div className="max-w-xs">
          <Label htmlFor="n-phone">WhatsApp number</Label>
          <Input
            id="n-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98250 00000"
            aria-invalid={!!fe.phone}
          />
          <FieldError>{fe.phone}</FieldError>
        </div>
      )}
      <fieldset className="space-y-1.5">
        <legend className="text-fg-muted mb-1 text-xs font-medium">Nudge me when</legend>
        {KINDS.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-[var(--accent)]"
              checked={p.kinds[k]}
              onChange={(e) => setP({ ...p, kinds: { ...p.kinds, [k]: e.target.checked } })}
            />
            {label}
          </label>
        ))}
        <label className="flex items-center gap-2 pt-1 text-sm">
          <input
            type="checkbox"
            className="accent-[var(--accent)]"
            checked={p.digest}
            onChange={(e) => setP({ ...p, digest: e.target.checked })}
          />
          Morning digest (due today, overdue, waiting on me) at 6:00 IST
        </label>
      </fieldset>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} Save notification settings
      </Button>
    </form>
  );
}
