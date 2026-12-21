"use client";

import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Archive, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { NOTE_CHANNEL_LABEL } from "@/lib/labels";
import { addClientNoteAction, archiveClientAction } from "../actions";

export function NoteForm({ clientId }: { clientId: string }) {
  const [state, action, pending] = useActionState(addClientNoteAction, null);
  const ref = useRef<HTMLFormElement>(null);
  const fe = (state && !state.ok && state.fieldErrors) || {};
  // Clear the note only after it was saved; keep the text on errors.
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form
      ref={ref}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-2"
    >
      <input type="hidden" name="clientId" value={clientId} />
      <div className="flex gap-2">
        <Select
          name="channel"
          defaultValue="WHATSAPP"
          aria-label="Channel"
          wrapperClassName="w-36 shrink-0"
        >
          {Object.entries(NOTE_CHANNEL_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Textarea
          name="body"
          aria-label="Note"
          placeholder="Called Neha: approved January plan, wants festive reels earlier"
          className="min-h-10 flex-1"
          required
        />
      </div>
      <FieldError>{fe.body}</FieldError>
      {state && !state.ok && !fe.body && <FieldError>{state.error}</FieldError>}
      <div className="flex justify-end">
        <Button size="sm" type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Send />} Log note
        </Button>
      </div>
    </form>
  );
}

export function ArchiveClientButton({ clientId, name }: { clientId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <>
      <Button variant="ghost" size="sm" className="hover:text-danger" onClick={() => setOpen(true)}>
        <Archive /> Archive
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Archive ${name}?`}
        description="The client disappears from lists but all tasks and history are kept. Only possible when no tasks are open."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Keep
          </Button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await archiveClientAction(clientId);
                if (res && !res.ok) {
                  toast({ title: res.error, tone: "error" });
                  setOpen(false);
                }
              })
            }
          >
            {pending && <Loader2 className="animate-spin" />} Archive client
          </Button>
        </div>
      </Dialog>
    </>
  );
}
