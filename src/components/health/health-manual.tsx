"use client";

import { useState, useTransition } from "react";
import { Loader2, RefreshCw, Star } from "lucide-react";
import { recalcHealthAction, setHealthManualAction } from "@/app/(app)/insight/actions";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { HEALTH_FLAGS, type HealthFlag } from "@/server/domain/health/score";
import { cn } from "@/lib/utils";

/** PM's monthly relationship rating (1–5) + manual flags (PLAN §7.5). */
export function HealthManual({
  clientId,
  month,
  rating,
  flags,
  canRate,
}: {
  clientId: string;
  month: string;
  rating: number | null;
  flags: HealthFlag[];
  canRate: boolean;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [r, setR] = useState(rating);
  const [f, setF] = useState<HealthFlag[]>(flags);
  const save = (nextR: number | null, nextF: HealthFlag[]) =>
    start(async () => {
      const res = await setHealthManualAction({
        clientId,
        month,
        manualRating: nextR,
        flags: nextF,
      });
      toast({
        title: res.ok
          ? `Health ${res.data.score < 0 ? "updated" : `now ${res.data.score}`}`
          : res.error,
        tone: res.ok ? "success" : "error",
      });
    });
  return (
    <div className="space-y-3" data-testid="health-manual">
      <div>
        <p className="text-fg-muted mb-1 text-xs font-medium">PM relationship rating this month</p>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              disabled={!canRate || pending}
              aria-label={`Rate ${n} of 5`}
              aria-pressed={r === n}
              onClick={() => {
                const next = r === n ? null : n;
                setR(next);
                save(next, f);
              }}
              className="disabled:cursor-default"
            >
              <Star
                className={cn(
                  "size-5 transition-colors",
                  r && n <= r ? "fill-warning text-warning" : "text-fg-subtle",
                )}
              />
            </button>
          ))}
          {pending && <Loader2 className="text-fg-subtle ml-2 size-4 animate-spin" />}
        </div>
      </div>
      <div>
        <p className="text-fg-muted mb-1 text-xs font-medium">Flags</p>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(HEALTH_FLAGS) as HealthFlag[]).map((k) => {
            const on = f.includes(k);
            return (
              <button
                key={k}
                type="button"
                disabled={!canRate || pending}
                aria-pressed={on}
                onClick={() => {
                  const next = on ? f.filter((x) => x !== k) : [...f, k];
                  setF(next);
                  save(r, next);
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-medium",
                  on
                    ? "border-danger/40 bg-danger/12 text-danger"
                    : "border-border text-fg-muted hover:bg-surface-hover",
                )}
              >
                {HEALTH_FLAGS[k]}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function RecalcButton({ clientId, month }: { clientId: string; month: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await recalcHealthAction({ clientId, month });
          toast({
            title: r.ok ? (r.message ?? "Recalculated") : r.error,
            tone: r.ok ? "success" : "error",
          });
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} Recalculate
    </Button>
  );
}
