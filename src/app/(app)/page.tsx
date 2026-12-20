import {
  AlertTriangle,
  CalendarClock,
  CheckCheck,
  CircleCheck,
  CirclePause,
  CircleDashed,
  Eye,
  Layers,
  Radio,
  RotateCcw,
  Zap,
} from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PulseDot } from "@/components/ui/pulse-dot";
import { requireUser } from "@/server/auth/session";
import { getStatusCounts } from "@/server/domain/task/queries";
import { formatDate, todayKey } from "@/lib/date";

export const metadata = { title: "Command Center" };

export default async function HomePage() {
  const user = await requireUser();
  const counts = await getStatusCounts(user);
  const first = user.name.split(" ")[0];

  const cards = [
    { label: "All tasks", value: counts.ALL, icon: Layers, tone: "text-accent" },
    {
      label: "Pending",
      value: counts.TODO + counts.IN_PROGRESS,
      icon: CircleDashed,
      tone: "text-status-progress",
    },
    { label: "Overdue", value: counts.OVERDUE, icon: AlertTriangle, tone: "text-danger" },
    { label: "In review", value: counts.IN_REVIEW, icon: Eye, tone: "text-status-review" },
    { label: "Revisions", value: counts.REVISION, icon: RotateCcw, tone: "text-status-revision" },
    { label: "On hold", value: counts.ON_HOLD, icon: CirclePause, tone: "text-status-hold" },
    {
      label: "Approved",
      value: counts.APPROVED,
      icon: CircleCheck,
      tone: "text-status-approved",
      hint: "Ready to schedule",
    },
    {
      label: "Scheduled",
      value: counts.SCHEDULED,
      icon: CalendarClock,
      tone: "text-status-scheduled",
    },
    { label: "Published", value: counts.PUBLISHED, icon: Radio, tone: "text-status-published" },
    {
      label: "Completed",
      value: counts.COMPLETED,
      icon: CheckCheck,
      tone: "text-status-completed",
    },
    { label: "Open ad-hoc", value: counts.ADHOC_OPEN, icon: Zap, tone: "text-status-review" },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-fg-subtle font-mono text-xs">{formatDate(todayKey())} · IST</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Good to see you, <span className="text-accent-gradient">{first}</span>
          </h1>
          <p className="text-fg-muted mt-1 text-sm">
            Command Center. Clickable cards, team strip and risk panels arrive in Phase 1.
          </p>
        </div>
        <PulseDot className="text-success" label="All systems live" />
      </section>

      <section
        aria-label="Task status counts"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
      >
        {cards.map((c) => (
          <StatCard
            key={c.label}
            label={c.label}
            value={c.value}
            icon={c.icon}
            toneClass={c.tone}
            hint={c.hint}
          />
        ))}
      </section>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Phase 0 · Foundation</CardTitle>
            <CardDescription>What&apos;s in place under the hood.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="text-fg-muted grid gap-2 text-sm sm:grid-cols-2">
            {[
              "Prisma schema v1 on Postgres (Neon / Docker / VPS)",
              "Auth.js login with roles from the database",
              "Single permissions policy: can(actor, action, resource)",
              "Task state machine + guards (unit-tested)",
              "Universal task codes, minted atomically",
              "Activity log + domain event outbox",
              "Storage, email, cron, queue adapters",
              "Design system: see the Design System page",
            ].map((t) => (
              <li key={t} className="flex items-start gap-2">
                <CircleCheck className="text-success mt-0.5 size-4 shrink-0" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
