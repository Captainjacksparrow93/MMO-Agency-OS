"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Printer, Save } from "lucide-react";
import { saveReportAction } from "@/app/(app)/insight/actions";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export function PrintButton() {
  return (
    <Button variant="secondary" size="sm" onClick={() => window.print()} data-testid="print-report">
      <Printer /> Download PDF
    </Button>
  );
}

type Manual = {
  reach?: number;
  engagement?: number;
  followersGained?: number;
  adSpend?: number;
  leads?: number;
  highlights?: string;
  nextFocus?: string;
};

const FIELDS: [keyof Manual, string, string][] = [
  ["reach", "Reach", "128000"],
  ["engagement", "Engagements", "5400"],
  ["followersGained", "Followers gained", "320"],
  ["adSpend", "Ad spend (₹)", "45000"],
  ["leads", "Leads", "86"],
];

/** Manual performance numbers + notes; saving freezes a new report version. */
export function ReportManualForm({
  clientId,
  month,
  initial,
}: {
  clientId: string;
  month: string;
  initial: Manual;
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(initial).map(([k, x]) => [k, x === undefined || x === null ? "" : String(x)]),
    ),
  );
  const [fe, setFe] = useState<Record<string, string>>({});
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await saveReportAction({ clientId, month, manual: v });
      if (res.ok) {
        toast({ title: res.message ?? "Report saved" });
        setFe({});
        router.refresh();
      } else {
        setFe(res.fieldErrors ?? {});
        toast({ title: res.error, tone: "error" });
      }
    });
  };
  return (
    <form onSubmit={save} className="space-y-3" data-testid="report-manual">
      <div className="grid gap-3 sm:grid-cols-5">
        {FIELDS.map(([k, label, ph]) => (
          <div key={k}>
            <Label htmlFor={`m-${k}`}>{label}</Label>
            <Input
              id={`m-${k}`}
              inputMode="numeric"
              value={v[k] ?? ""}
              placeholder={ph}
              onChange={(e) => setV({ ...v, [k]: e.target.value })}
              aria-invalid={!!fe[`manual.${k}`]}
            />
            <FieldError>{fe[`manual.${k}`]}</FieldError>
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="m-highlights">Highlights</Label>
          <Textarea
            id="m-highlights"
            value={v.highlights ?? ""}
            onChange={(e) => setV({ ...v, highlights: e.target.value })}
            placeholder="Reel #3 hit 40k views; festive carousel drove 30 DMs"
          />
        </div>
        <div>
          <Label htmlFor="m-next">Focus for next month</Label>
          <Textarea
            id="m-next"
            value={v.nextFocus ?? ""}
            onChange={(e) => setV({ ...v, nextFocus: e.target.value })}
            placeholder="More UGC, test a lead-gen ad set"
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending} data-testid="save-report">
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Save report version
        </Button>
      </div>
    </form>
  );
}
