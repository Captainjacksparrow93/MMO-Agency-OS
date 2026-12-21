"use client";

import { startTransition, useActionState } from "react";
import Link from "next/link";
import { Loader2, Save } from "lucide-react";
import type { ActionResult } from "@/server/action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CLIENT_LINK_KEYS, CLIENT_LINK_LABELS } from "@/lib/schemas/client";
import { CLIENT_STATUS_LABEL } from "@/lib/labels";

export type ClientFormValues = {
  clientId?: string;
  code?: string;
  name?: string;
  logoUrl?: string | null;
  industry?: string | null;
  status?: string;
  packageDescription?: string | null;
  startDate?: string | null;
  driveFolderUrl?: string | null;
  driveLinks?: Record<string, string> | null;
  socialLinks?: Record<string, string> | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  executionPmId?: string | null;
  commsPmId?: string | null;
  spilloverCountsAgainst?: string;
};

type Pm = { id: string; name: string };

export function ClientForm({
  action,
  initial = {},
  pms,
  cancelHref,
}: {
  action: (
    prev: ActionResult<{ code: string }> | null,
    fd: FormData,
  ) => Promise<ActionResult<{ code: string }>>;
  initial?: ClientFormValues;
  pms: { execution: Pm[]; comms: Pm[] };
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const fe = (!state?.ok && state?.fieldErrors) || {};
  const isEdit = !!initial.clientId;

  const field = (
    name: keyof ClientFormValues & string,
    label: string,
    props: React.ComponentProps<"input"> = {},
  ) => (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        defaultValue={(initial[name] as string | null | undefined) ?? ""}
        aria-invalid={!!fe[name]}
        {...props}
      />
      <FieldError>{fe[name]}</FieldError>
    </div>
  );

  return (
    <form
      // Submit without React's automatic form reset so a validation error keeps the user's input.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
      className="space-y-5"
    >
      {isEdit && <input type="hidden" name="clientId" value={initial.clientId} />}
      {state && !state.ok && (
        <p
          role="alert"
          className="border-danger/30 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {state.error}
        </p>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Basics</CardTitle>
            <CardDescription>
              The 3-letter client code goes into every task code and can&apos;t change later.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {field("name", "Client name", { required: true, autoFocus: !isEdit })}
          {isEdit ? (
            <div>
              <Label>Client code</Label>
              <p className="border-border bg-surface-strong text-accent flex h-10 items-center rounded-lg border px-3 font-mono text-sm">
                {initial.code}
              </p>
            </div>
          ) : (
            field("code", "Client code (3 letters)", {
              required: true,
              maxLength: 3,
              pattern: "[A-Za-z]{3}",
              className: "font-mono uppercase",
              placeholder: "BIO",
            })
          )}
          <div>
            <Label htmlFor="status">Status</Label>
            <Select id="status" name="status" defaultValue={initial.status ?? "ACTIVE"}>
              {Object.entries(CLIENT_STATUS_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </div>
          {field("industry", "Industry", { placeholder: "Skincare" })}
          {field("startDate", "Start date", { type: "date" })}
          {field("logoUrl", "Logo URL", { type: "url", placeholder: "https://…" })}
          <div className="sm:col-span-2">
            <Label htmlFor="packageDescription">Package</Label>
            <Textarea
              id="packageDescription"
              name="packageDescription"
              className="min-h-16"
              defaultValue={initial.packageDescription ?? ""}
              placeholder="12 posts, 8 reels, 20 stories / month + Meta ads"
            />
            <FieldError>{fe.packageDescription}</FieldError>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>People</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="executionPmId">Execution PM</Label>
            <Select
              id="executionPmId"
              name="executionPmId"
              defaultValue={initial.executionPmId ?? ""}
              aria-invalid={!!fe.executionPmId}
            >
              <option value="">— None —</option>
              {pms.execution.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
            <FieldError>{fe.executionPmId}</FieldError>
          </div>
          <div>
            <Label htmlFor="commsPmId">Client Comms PM</Label>
            <Select
              id="commsPmId"
              name="commsPmId"
              defaultValue={initial.commsPmId ?? ""}
              aria-invalid={!!fe.commsPmId}
            >
              <option value="">— None —</option>
              {pms.comms.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
            <FieldError>{fe.commsPmId}</FieldError>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="spilloverCountsAgainst">Spilled work counts against</Label>
            <Select
              id="spilloverCountsAgainst"
              name="spilloverCountsAgainst"
              defaultValue={initial.spilloverCountsAgainst ?? "ORIGINAL"}
            >
              <option value="ORIGINAL">
                The original month (trackers show the real shortfall)
              </option>
              <option value="NEW">The new month (carry it forward)</option>
            </Select>
          </div>
          {field("contactName", "Client contact")}
          {field("contactPhone", "WhatsApp / phone", { type: "tel", placeholder: "+91 98…" })}
          {field("contactEmail", "Contact email", { type: "email" })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Links</CardTitle>
            <CardDescription>Shown as quick links on the client page.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {field("driveFolderUrl", "Drive folder", {
            type: "url",
            placeholder: "https://drive.google.com/…",
          })}
          {CLIENT_LINK_KEYS.drive.map((k) => (
            <div key={k}>
              <Label htmlFor={`driveLinks.${k}`}>Drive · {CLIENT_LINK_LABELS[k]}</Label>
              <Input
                id={`driveLinks.${k}`}
                name={`driveLinks.${k}`}
                type="url"
                defaultValue={initial.driveLinks?.[k] ?? ""}
                aria-invalid={!!fe[`driveLinks.${k}`]}
              />
              <FieldError>{fe[`driveLinks.${k}`]}</FieldError>
            </div>
          ))}
          {CLIENT_LINK_KEYS.social.map((k) => (
            <div key={k}>
              <Label htmlFor={`socialLinks.${k}`}>{CLIENT_LINK_LABELS[k]}</Label>
              <Input
                id={`socialLinks.${k}`}
                name={`socialLinks.${k}`}
                type="url"
                defaultValue={initial.socialLinks?.[k] ?? ""}
                aria-invalid={!!fe[`socialLinks.${k}`]}
              />
              <FieldError>{fe[`socialLinks.${k}`]}</FieldError>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" asChild>
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />}
          {isEdit ? "Save changes" : "Create client"}
        </Button>
      </div>
    </form>
  );
}
