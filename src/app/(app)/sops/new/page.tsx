import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SopEditor } from "@/components/sops/sop-editor";
import { requirePermission } from "@/server/auth/session";
import { getTaskFormOptions } from "@/server/domain/task/queries";

export const metadata = { title: "New SOP" };

export default async function NewSopPage({ searchParams }: PageProps<"/sops/new">) {
  const sp = await searchParams;
  const kind = sp.kind === "CLIENT" ? "CLIENT" : "STANDARD";
  await requirePermission(kind === "CLIENT" ? "sop.manageClient" : "sop.manageStandard");
  const opts = await getTaskFormOptions();
  const clientCode = typeof sp.client === "string" ? sp.client.toUpperCase() : undefined;
  const client = opts.clients.find((c) => c.code === clientCode);
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link
        href={client ? `/clients/${client.code}` : "/sops"}
        className="text-fg-muted hover:text-fg inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" /> {client ? client.name : "SOPs"}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">
        {kind === "CLIENT" ? "New client instructions" : "New Standard SOP"}
      </h1>
      <SopEditor
        clients={opts.clients}
        types={opts.types}
        initial={{
          kind,
          clientId: client?.id,
          title: client ? `${client.name} — Client Instructions` : "",
          taskTypes: [],
          platforms: [],
          isActive: true,
          items: [{ text: "", isRequired: true, phase: "SUBMIT", helpUrl: "" }],
        }}
      />
    </div>
  );
}
