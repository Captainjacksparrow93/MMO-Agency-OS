"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Copy, Loader2, Plus, Save, Star, Trash2, Wand2 } from "lucide-react";
import type { Platform } from "@/generated/prisma/enums";
import {
  copyPlanAction,
  savePlanAction,
  setDefaultPlanAction,
} from "@/app/(app)/deliverables/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";
import { cn } from "@/lib/utils";

type Line = {
  key: number;
  id?: string;
  platform: Platform | "";
  typeCode: string;
  quantity: number;
  weekdays: number[];
};
const DAYS = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
let k = 1;

/** Monthly deliverable plan (PLAN §5.1): what we promised, and the posting rhythm. */
export function PlanEditor({
  clientId,
  clientCode,
  month,
  monthLabel,
  initial,
  isDefault,
  hasDefault,
  hasPrev,
  types,
  rhythmDefaults,
  canEdit,
  canCreate,
}: {
  clientId: string;
  clientCode: string;
  month: string;
  monthLabel: string;
  initial: Omit<Line, "key">[];
  isDefault: boolean;
  hasDefault: boolean;
  hasPrev: boolean;
  types: { code: string; name: string }[];
  rhythmDefaults: Record<string, number[]>;
  canEdit: boolean;
  canCreate: boolean;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [lines, setLines] = useState<Line[]>(() => initial.map((l) => ({ ...l, key: k++ })));
  const [fe, setFe] = useState<Record<string, string>>({});
  const dirty =
    JSON.stringify(
      lines.map((l) => ({
        id: l.id,
        platform: l.platform,
        typeCode: l.typeCode,
        quantity: l.quantity,
        weekdays: l.weekdays,
      })),
    ) !==
    JSON.stringify(
      initial.map((l) => ({
        id: l.id,
        platform: l.platform,
        typeCode: l.typeCode,
        quantity: l.quantity,
        weekdays: l.weekdays,
      })),
    );
  const set = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const total = lines.reduce((a, l) => a + (Number(l.quantity) || 0), 0);

  const run = (
    fn: () => Promise<{
      ok: boolean;
      error?: string;
      message?: string;
      fieldErrors?: Record<string, string>;
    }>,
  ) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast({ title: res.message ?? "Saved" });
        setFe({});
      } else {
        setFe(res.fieldErrors ?? {});
        toast({ title: res.error ?? "Something went wrong", tone: "error" });
      }
    });

  const save = () =>
    run(() =>
      savePlanAction({
        clientId,
        month,
        lines: lines.map((l) => ({
          id: l.id,
          platform: l.platform || null,
          typeCode: l.typeCode,
          quantity: l.quantity,
          weekdays: l.weekdays,
        })),
      }),
    );

  if (!lines.length && !canEdit)
    return <p className="text-fg-subtle text-sm">No plan for {monthLabel}.</p>;

  return (
    <div className="space-y-3" data-testid="plan-editor">
      {!lines.length && (
        <div className="border-border text-fg-muted flex flex-wrap items-center gap-2 rounded-xl border border-dashed p-4 text-sm">
          No plan for {monthLabel} yet.
          {canEdit && hasDefault && (
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => run(() => copyPlanAction({ clientId, toMonth: month }))}
            >
              <Copy /> Copy the package default
            </Button>
          )}
          {canEdit && hasPrev && (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                run(() =>
                  copyPlanAction({ clientId, toMonth: month, fromMonth: prevMonthOf(month) }),
                )
              }
            >
              <Copy /> Copy last month
            </Button>
          )}
        </div>
      )}
      {lines.length > 0 && (
        <div className="border-border overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-fg-subtle border-border border-b text-left text-[11px] uppercase">
                <th className="px-3 py-2 font-medium">Platform</th>
                <th className="px-2 py-2 font-medium">Type</th>
                <th className="w-24 px-2 py-2 font-medium">Qty</th>
                <th className="px-2 py-2 font-medium">Posting rhythm</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr
                  key={l.key}
                  className="border-border border-b last:border-0"
                  data-testid="plan-line"
                >
                  <td className="px-3 py-1.5">
                    <Select
                      aria-label={`Line ${i + 1} platform`}
                      value={l.platform}
                      disabled={!canEdit}
                      onChange={(e) => set(l.key, { platform: e.target.value as Platform | "" })}
                      className="h-9 text-xs"
                    >
                      <option value="">No platform</option>
                      {Object.entries(PLATFORM_LABELS).map(([v, lab]) => (
                        <option key={v} value={v}>
                          {lab}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-2 py-1.5">
                    <Select
                      aria-label={`Line ${i + 1} type`}
                      value={l.typeCode}
                      disabled={!canEdit}
                      onChange={(e) =>
                        set(l.key, {
                          typeCode: e.target.value,
                          weekdays: l.weekdays.length
                            ? l.weekdays
                            : (rhythmDefaults[e.target.value] ?? []),
                        })
                      }
                      className="h-9 text-xs"
                    >
                      <option value="">Pick a type</option>
                      {types.map((t) => (
                        <option key={t.code} value={t.code}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-2 py-1.5">
                    <Input
                      aria-label={`Line ${i + 1} quantity`}
                      type="number"
                      min={1}
                      max={200}
                      value={l.quantity}
                      disabled={!canEdit}
                      onChange={(e) => set(l.key, { quantity: Number(e.target.value) })}
                      className="h-9 text-xs"
                      aria-invalid={!!fe[`lines.${i}.quantity`]}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="flex gap-1">
                      {DAYS.map((d, wd) => {
                        const on = l.weekdays.includes(wd);
                        return (
                          <button
                            key={wd}
                            type="button"
                            disabled={!canEdit}
                            aria-pressed={on}
                            title={DAY_NAMES[wd]}
                            aria-label={`Line ${i + 1} ${DAY_NAMES[wd]}`}
                            onClick={() =>
                              set(l.key, {
                                weekdays: on
                                  ? l.weekdays.filter((x) => x !== wd)
                                  : [...l.weekdays, wd].sort(),
                              })
                            }
                            className={cn(
                              "size-7 rounded-md border text-[11px] font-medium",
                              on
                                ? "border-accent/50 bg-accent/15 text-fg"
                                : "border-border text-fg-subtle",
                            )}
                          >
                            {d}
                          </button>
                        );
                      })}
                      {!l.weekdays.length && (
                        <span className="text-fg-subtle self-center pl-1 text-[11px]">any day</span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    {canEdit && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="hover:text-danger size-8"
                        aria-label={`Remove line ${i + 1}`}
                        onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              setLines((ls) => [
                ...ls,
                { key: k++, platform: "INSTAGRAM", typeCode: "", quantity: 4, weekdays: [] },
              ])
            }
          >
            <Plus /> Add line
          </Button>
        )}
        <span className="text-fg-muted text-xs">
          <b className="tabular text-fg font-mono">{total}</b> deliverables in {monthLabel}
          {isDefault && (
            <span className="text-accent ml-2">
              <Star className="inline size-3" /> package default
            </span>
          )}
        </span>
        <span className="flex-1" />
        {canEdit && lines.length > 0 && !isDefault && !dirty && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => run(() => setDefaultPlanAction({ clientId, month }))}
          >
            <Star /> Make package default
          </Button>
        )}
        {canCreate && lines.length > 0 && !dirty && (
          <Button size="sm" variant="secondary" asChild>
            <Link
              href={`/tasks/new?client=${clientCode}&month=${month}&from=plan`}
              data-testid="generate-tasks"
            >
              <Wand2 /> Generate tasks
            </Link>
          </Button>
        )}
        {canEdit && dirty && (
          <Button size="sm" onClick={save} disabled={pending} data-testid="save-plan">
            {pending ? <Loader2 className="animate-spin" /> : <Save />} Save plan
          </Button>
        )}
      </div>
    </div>
  );
}

function prevMonthOf(m: string) {
  const [y, mm] = m.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mm - 2, 1));
  return d.toISOString().slice(0, 7);
}
