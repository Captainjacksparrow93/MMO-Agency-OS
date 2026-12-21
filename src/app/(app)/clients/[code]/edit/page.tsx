import { notFound } from "next/navigation";
import { requirePermission } from "@/server/auth/session";
import { getClientByCode, listPmCandidates } from "@/server/domain/client/queries";
import { DomainError } from "@/server/domain/errors";
import { toDateKey } from "@/lib/date";
import { updateClientAction } from "../../actions";
import { ClientForm } from "../../client-form";

export const metadata = { title: "Edit client" };

export default async function EditClientPage({ params }: PageProps<"/clients/[code]/edit">) {
  const { code } = await params;
  const user = await requirePermission("client.edit");
  const client = await getClientByCode(user, code).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const pms = await listPmCandidates();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Edit {client.name}</h1>
      <ClientForm
        action={updateClientAction}
        pms={pms}
        cancelHref={`/clients/${client.code}`}
        initial={{
          ...client,
          clientId: client.id,
          startDate: client.startDate ? toDateKey(client.startDate) : null,
          driveLinks: client.driveLinks as Record<string, string> | null,
          socialLinks: client.socialLinks as Record<string, string> | null,
        }}
      />
    </div>
  );
}
