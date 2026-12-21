import Link from "next/link";
import { Flag, Gauge } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ClientLogo } from "@/components/ui/client-logo";
import { EmptyState } from "@/components/ui/empty-state";
import { HealthBadge, Sparkline } from "@/components/health/health-ui";
import { requirePermission } from "@/server/auth/session";
import { getHealthOverview } from "@/server/domain/health/service";
import { HEALTH_FLAGS } from "@/server/domain/health/score";
import { formatDate } from "@/lib/date";

export const metadata = { title: "Client Health" };

export default async function HealthPage() {
  const user = await requirePermission("health.view");
  const data = await getHealthOverview(user);
  const counts = { green: 0, amber: 0, red: 0 } as Record<string, number>;
  for (const c of data.clients) if (c.band) counts[c.band]!++;
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Client Health</h1>
        <p className="text-fg-muted text-sm">
          {formatDate(`${data.month}-01`).slice(3)} · {counts.green} healthy · {counts.amber} to
          watch · {counts.red} at risk. Worst first. Scores refresh daily and after task changes.
        </p>
      </header>
      {data.clients.length === 0 ? (
        <EmptyState icon={Gauge} title="No active clients" />
      ) : (
        <div className="grid gap-3">
          {data.clients.map((c) => {
            const drags = c.factors
              .filter((f) => f.score !== null && f.score < 0.7)
              .sort((a, b) => a.score! * a.weight - b.score! * b.weight)
              .slice(0, 2);
            return (
              <Link
                key={c.client.id}
                href={`/clients/${c.client.code}?tab=health`}
                data-testid="health-row"
              >
                <Card interactive className="flex flex-wrap items-center gap-4 p-4">
                  <ClientLogo client={c.client} />
                  <div className="min-w-40 flex-1">
                    <p className="font-medium">{c.client.name}</p>
                    <p className="text-fg-subtle text-xs">
                      {drags.length
                        ? `Dragged down by: ${drags.map((d) => d.label.toLowerCase()).join(", ")}`
                        : c.score === null
                          ? "Not enough data yet"
                          : "No weak spots"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.flags.map((f) => (
                      <Badge key={f} tone="danger">
                        <Flag /> {HEALTH_FLAGS[f]}
                      </Badge>
                    ))}
                  </div>
                  <Sparkline points={c.trend} thresholds={data.thresholds} />
                  <HealthBadge score={c.score} band={c.band} />
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
