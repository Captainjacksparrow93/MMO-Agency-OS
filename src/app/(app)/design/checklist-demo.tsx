"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChecklistItem } from "@/components/ui/checklist-item";
import { ProgressBar } from "@/components/ui/progress-bar";

const ITEMS = [
  { id: "1", text: "Exported in 1080×1920", kind: "STANDARD" as const, required: true },
  { id: "2", text: "Safe zones checked for captions", kind: "STANDARD" as const, required: true },
  {
    id: "3",
    text: "File named with task code",
    kind: "STANDARD" as const,
    required: true,
    helpUrl: "https://example.com",
  },
  { id: "4", text: "Never use red in Biotane posts", kind: "CLIENT" as const, required: true },
  { id: "5", text: "Logo bottom-right only", kind: "CLIENT" as const, required: true },
  { id: "6", text: "Add trending audio suggestion", kind: "STANDARD" as const, required: false },
];

/** Interactive preview of checklist gating (real logic ships in Phase 2). */
export function ChecklistDemo() {
  const [done, setDone] = useState<Record<string, boolean>>({ "1": true });
  const required = ITEMS.filter((i) => i.required);
  const remaining = required.filter((i) => !done[i.id]).length;
  return (
    <div className="space-y-3">
      <ProgressBar
        value={required.length - remaining}
        max={required.length}
        label="Required checklist items ticked"
      />
      <div className="space-y-2">
        {ITEMS.map((i) => (
          <ChecklistItem
            key={i.id}
            text={i.text}
            kind={i.kind}
            required={i.required}
            helpUrl={i.helpUrl}
            checked={!!done[i.id]}
            failed={i.id === "5" && !done[i.id]}
            meta={done[i.id] ? "You · just now" : null}
            onToggle={(v) => setDone((d) => ({ ...d, [i.id]: v }))}
          />
        ))}
      </div>
      <div className="border-border bg-surface-strong/70 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
        <p className="text-fg-muted text-sm">
          {remaining
            ? `Tick ${remaining} remaining checklist item${remaining === 1 ? "" : "s"} to submit`
            : "All set. Ready for review."}
        </p>
        <Button disabled={remaining > 0}>
          <Send /> Submit for review
        </Button>
      </div>
    </div>
  );
}
