import Link from "next/link";
import { BarChart3, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientLogo } from "@/components/ui/client-logo";
import { EmptyState } from "@/components/ui/empty-state";
import { requirePermission } from "@/server/auth/session";
import { defaultReportMonth, listSavedReports } from "@/server/domain/report/service";
import { getTaskFormOptions } from "@/server/domain/task/queries";
import { formatDate, formatDateTime } from "@/lib/date";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  const user = await requirePermission("report.view");
  const [saved, opts] = await Promise.all([listSavedReports(user), getTaskFormOptions()]);
  const month = defaultReportMonth();
  const label = formatDate(`${month}-01`).slice(3);
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="text-fg-muted text-sm">
          Monthly client reports: delivery numbers are automatic; add performance numbers, save a
          version, download the PDF.
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>{label} reports</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {opts.clients.map((c) => (
            <Button key={c.id} variant="secondary" className="justify-start" asChild>
              <Link href={`/reports/${c.code}/${month}`}>
                <BarChart3 /> {c.name}
              </Link>
            </Button>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Recently saved</CardTitle>
        </CardHeader>
        <CardContent>
          {saved.length === 0 ? (
            <EmptyState icon={FileText} title="No saved reports yet" />
          ) : (
            <ul className="divide-border divide-y">
              {saved.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/reports/${r.client.code}/${r.month}?v=${r.id}`}
                    className="hover:bg-surface-hover flex items-center gap-3 px-2 py-2"
                  >
                    <ClientLogo client={r.client} size="sm" />
                    <span className="flex-1 text-sm">
                      {r.client.name} · {formatDate(`${r.month}-01`).slice(3)}{" "}
                      <span className="text-fg-subtle font-mono text-xs">v{r.version}</span>
                    </span>
                    <span className="text-fg-subtle text-xs">
                      {formatDateTime(r.createdAt)}
                      {r.createdBy ? ` · ${r.createdBy.name}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
