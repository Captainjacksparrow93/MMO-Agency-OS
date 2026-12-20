import { CalendarClock, CircleDashed, Eye, Plus, Radio, Trash2, Zap } from "lucide-react";
import { Avatar, AssigneeTag } from "@/components/ui/avatar";
import { Badge, TaskCode } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress-bar";
import { PulseDot } from "@/components/ui/pulse-dot";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { StatusPill } from "@/components/ui/status-pill";
import { TaskChip } from "@/components/ui/task-chip";
import { TASK_STATUSES } from "@/server/domain/task/status";
import { requireUser } from "@/server/auth/session";
import { ChecklistDemo } from "./checklist-demo";

export const metadata = { title: "Design System" };

const people = [
  { name: "Pranjal Shah", colour: "#22d3ee" },
  { name: "Bhavik Patel", colour: "#a78bfa" },
  { name: "Ayush Mehta", colour: "#f472b6" },
  { name: "Sarvesh Joshi", colour: "#fbbf24" },
  { name: "Bhargavi Rao", colour: "#4ade80" },
];

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const SWATCHES = [
  ["bg", "bg-bg"],
  ["bg-elevated", "bg-bg-elevated"],
  ["surface-strong", "bg-surface-strong"],
  ["accent gradient", "bg-accent-gradient"],
  ["danger", "bg-danger"],
  ["warning", "bg-warning"],
  ["success", "bg-success"],
] as const;

export default async function DesignPage() {
  await requireUser();
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <p className="text-fg-subtle font-mono text-xs">/design</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Design <span className="text-accent-gradient">System</span>
        </h1>
        <p className="text-fg-muted mt-1 max-w-2xl text-sm">
          Tokens and components every page uses. Dark-first mission control, AA contrast, status
          never shown by colour alone, and motion that respects reduced-motion settings. Toggle
          light mode in the header.
        </p>
      </header>

      <Section
        title="Colour tokens"
        description="CSS variables in globals.css, exposed as Tailwind colours."
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {SWATCHES.map(([name, cls]) => (
            <div key={name} className="space-y-1.5">
              <div className={`ring-border h-14 rounded-lg ring-1 ${cls}`} />
              <p className="text-fg-muted font-mono text-[11px]">{name}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Typography"
        description="Geist for UI, Geist Mono for task codes, counts and timestamps."
      >
        <div className="space-y-2">
          <p className="text-3xl font-semibold tracking-tight">Command Center</p>
          <p className="text-lg font-medium">
            Biotane · Instagram · Reel #3 — Winter skincare routine
          </p>
          <p className="text-fg-muted text-sm">
            Body text in muted foreground for secondary information.
          </p>
          <p className="tabular font-mono text-sm">BIO-2601-RL-03 · 05 Jan, 03:30 pm · 1,284</p>
        </div>
      </Section>

      <Section
        title="Status pills"
        description="PLAN §3.3 pipeline. Icon + label + colour, with a soft glow."
      >
        <div className="flex flex-wrap gap-2">
          {TASK_STATUSES.map((s) => (
            <StatusPill key={s} status={s} />
          ))}
          <StatusPill status="IN_REVIEW" detail="Client" />
          <StatusPill status="REVISION" detail="Internal" />
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Buttons">
          <div className="flex flex-wrap gap-2">
            <Button>
              <Plus /> New task
            </Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="success">Approve</Button>
            <Button variant="warning">Request revision</Button>
            <Button variant="danger">
              <Trash2 /> Cancel task
            </Button>
            <Button disabled>Disabled</Button>
            <Button size="sm">Small</Button>
          </div>
        </Section>

        <Section title="Badges & codes">
          <div className="flex flex-wrap items-center gap-2">
            <TaskCode code="BIO-2601-RL-03" />
            <Badge>Neutral</Badge>
            <Badge tone="accent">Instagram</Badge>
            <Badge tone="violet">
              <Zap /> Ad-hoc
            </Badge>
            <Badge tone="warning">↪ spilled</Badge>
            <Badge tone="danger">Overdue</Badge>
            <Badge tone="success">Billable</Badge>
            <PulseDot className="text-danger" label="Overdue" />
            <PulseDot className="text-success" label="Live" />
          </div>
        </Section>
      </div>

      <Section title="Avatars" description="Personal colour ring on every assignee, everywhere.">
        <div className="flex flex-wrap items-center gap-4">
          {people.map((p) => (
            <Avatar key={p.name} user={p} size="md" />
          ))}
          <Avatar user={people[0]!} size="lg" />
          {people.slice(0, 3).map((p) => (
            <AssigneeTag key={p.name} user={p} />
          ))}
        </div>
      </Section>

      <Section
        title="Stat cards"
        description="Count-up numbers and hover lift. Clickable filters land in Phase 1."
      >
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard
            label="Pending"
            value={42}
            icon={CircleDashed}
            toneClass="text-status-progress"
          />
          <StatCard label="In review" value={17} icon={Eye} toneClass="text-status-review" />
          <StatCard
            label="Scheduled"
            value={23}
            icon={CalendarClock}
            toneClass="text-status-scheduled"
          />
          <StatCard
            label="Published"
            value={128}
            icon={Radio}
            toneClass="text-status-published"
            hint="This month"
          />
        </div>
      </Section>

      <Section
        title="Task chips"
        description="Monospace code, assignee colour stripe, ad-hoc and spilled badges."
      >
        <div className="space-y-2">
          <TaskChip
            task={{
              code: "BIO-2601-RL-03",
              title: "Biotane · Instagram · Reel #3 — Winter skincare routine",
              status: "IN_PROGRESS",
              platform: "INSTAGRAM",
              dueLabel: "Today",
              assignee: people[0],
            }}
          />
          <TaskChip
            task={{
              code: "AMZ-2601-PS-12",
              title: "Amazone · LinkedIn · Post #12 — Hiring announcement",
              status: "REVISION",
              platform: "LINKEDIN",
              dueLabel: "2d late",
              overdue: true,
              assignee: people[1],
            }}
          />
          <TaskChip
            task={{
              code: "BIO-2601-AH-02",
              title: "Biotane · Urgent festive post — Makar Sankranti",
              status: "IN_REVIEW",
              kind: "ADHOC",
              priority: "URGENT",
              platform: "INSTAGRAM",
              dueLabel: "14 Jan",
              assignee: people[2],
            }}
          />
          <TaskChip
            task={{
              code: "SPR-2601-CR-04",
              title: "Sprout · Instagram · Carousel #4 — Recipe week",
              status: "SCHEDULED",
              platform: "INSTAGRAM",
              spilled: true,
              dueLabel: "03 Feb",
              assignee: people[3],
            }}
          />
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section
          title="Checklist gating"
          description="Standard SOP items vs Client Instructions. Submit unlocks when all required items are ticked."
        >
          <ChecklistDemo />
        </Section>

        <div className="space-y-6">
          <Section title="Progress bars" description="Single and stacked (deliverables tracker).">
            <div className="space-y-4">
              <div>
                <div className="text-fg-muted mb-1.5 flex justify-between text-xs">
                  <span>IG Reels</span>
                  <span className="font-mono">5 / 8</span>
                </div>
                <ProgressBar
                  max={8}
                  label="IG Reels"
                  segments={[
                    { value: 3, className: "bg-status-published", label: "Published" },
                    { value: 1, className: "bg-status-approved", label: "Approved" },
                    { value: 1, className: "bg-status-review", label: "In review" },
                  ]}
                />
              </div>
              <div>
                <div className="text-fg-muted mb-1.5 flex justify-between text-xs">
                  <span>Overall delivered</span>
                  <span className="font-mono">72%</span>
                </div>
                <ProgressBar value={72} label="Overall delivered" />
              </div>
            </div>
          </Section>

          <Section title="Form fields">
            <div className="space-y-3">
              <div>
                <Label htmlFor="d-topic">Topic</Label>
                <Input id="d-topic" placeholder="Winter skincare routine" />
              </div>
              <div>
                <Label htmlFor="d-brief">Brief</Label>
                <Textarea id="d-brief" placeholder="What should this post achieve?" />
              </div>
            </div>
          </Section>

          <Section title="Skeleton loaders">
            <div className="space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-10 w-full" />
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
