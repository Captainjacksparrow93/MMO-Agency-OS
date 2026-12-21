import Link from "next/link";
import { ArrowLeft, Building2 } from "lucide-react";
import { BulkTaskTable } from "@/components/tasks/bulk-task-table";
import { ClientLogo } from "@/components/ui/client-logo";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requirePermission } from "@/server/auth/session";
import { getTaskFormOptions } from "@/server/domain/task/queries";
import { monthKey, todayKey } from "@/lib/date";
import { listTemplates } from "@/server/domain/deliverable/service";

export const metadata = { title: "New tasks" };

export default async function NewTasksPage({ searchParams }: PageProps<"/tasks/new">) {
  await requirePermission("task.create");
  const sp = await searchParams;
  const code = typeof sp.client === "string" ? sp.client.toUpperCase() : undefined;
  const opts = await getTaskFormOptions();
  const client = opts.clients.find((c) => c.code === code);

  if (!client)
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight">New tasks</h1>
        <p className="text-fg-muted text-sm">Which client are these for?</p>
        {opts.clients.length === 0 ? (
          <EmptyState icon={Building2} title="No clients yet">
            <Link href="/clients/new" className="text-accent">
              Create a client
            </Link>{" "}
            first.
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {opts.clients.map((c) => (
              <Link key={c.id} href={`/tasks/new?client=${c.code}`}>
                <Card interactive className="flex items-center gap-3 p-4">
                  <ClientLogo client={c} />
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-fg-subtle font-mono text-xs">{c.code}</p>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    );

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div>
        <Link
          href={`/clients/${client.code}?tab=tasks`}
          className="text-fg-muted hover:text-fg inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-4" /> {client.name}
        </Link>
        <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold tracking-tight">
          <ClientLogo client={client} size="sm" /> New tasks for {client.name}
        </h1>
        <p className="text-fg-muted text-sm">
          Codes like <span className="text-accent font-mono">{client.code}-2701-RL-03</span> and
          titles are generated automatically.
        </p>
      </div>
      <BulkTaskTable
        client={client}
        today={todayKey()}
        defaultMonth={
          typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month)
            ? sp.month
            : monthKey(todayKey())
        }
        autoGenerate={sp.from === "plan"}
        templates={await listTemplates(client.id)}
        types={opts.types.map((t) => ({
          code: t.code,
          name: t.name,
          isSocial: t.isSocial,
          defaultRequiresPublishing: t.defaultRequiresPublishing,
        }))}
        users={opts.users.map((u) => ({ id: u.id, name: u.name, email: u.email }))}
      />
    </div>
  );
}
