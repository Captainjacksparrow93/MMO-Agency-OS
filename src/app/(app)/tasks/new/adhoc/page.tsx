import { Zap } from "lucide-react";
import { AdhocForm } from "@/components/tasks/adhoc-form";
import { requirePermission } from "@/server/auth/session";
import { getTaskFormOptions } from "@/server/domain/task/queries";

export const metadata = { title: "New ad-hoc task" };

export default async function NewAdhocPage({ searchParams }: PageProps<"/tasks/new/adhoc">) {
  await requirePermission("task.create");
  const sp = await searchParams;
  const opts = await getTaskFormOptions();
  const code = typeof sp.client === "string" ? sp.client.toUpperCase() : undefined;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Zap className="text-status-review size-6" /> New ad-hoc task
        </h1>
        <p className="text-fg-muted text-sm">
          One-off requests outside the monthly plan. They get an AH code and live in the Ad-hoc tab.
        </p>
      </div>
      <AdhocForm
        clients={opts.clients}
        types={opts.types.map((t) => ({
          code: t.code,
          name: t.name,
          isSocial: t.isSocial,
          defaultRequiresPublishing: t.defaultRequiresPublishing,
        }))}
        users={opts.users}
        defaultClientId={opts.clients.find((c) => c.code === code)?.id}
      />
    </div>
  );
}
