"use client";

import { startTransition, useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { changePasswordAction } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  const fe = (state && !state.ok && state.fieldErrors) || {};
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        startTransition(async () => {
          await action(fd);
        });
      }}
      className="max-w-sm space-y-3"
    >
      {state?.ok && (
        <p role="status" className="text-success text-sm">
          Password changed.
        </p>
      )}
      {state && !state.ok && !state.fieldErrors && (
        <p role="alert" className="text-danger text-sm">
          {state.error}
        </p>
      )}
      {(
        [
          ["current", "Current password", "current-password"],
          ["next", "New password", "new-password"],
          ["confirm", "Repeat new password", "new-password"],
        ] as const
      ).map(([name, label, ac]) => (
        <div key={name}>
          <Label htmlFor={name}>{label}</Label>
          <Input
            id={name}
            name={name}
            type="password"
            autoComplete={ac}
            required
            aria-invalid={!!fe[name]}
          />
          <FieldError>{fe[name]}</FieldError>
        </div>
      ))}
      <p className="text-fg-subtle text-xs">At least 10 characters with letters and a number.</p>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} Change password
      </Button>
    </form>
  );
}
