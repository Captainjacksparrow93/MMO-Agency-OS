import { requirePermission } from "@/server/auth/session";
import { listPmCandidates } from "@/server/domain/client/queries";
import { createClientAction } from "../actions";
import { ClientForm } from "../client-form";

export const metadata = { title: "New client" };

export default async function NewClientPage() {
  await requirePermission("client.create");
  const pms = await listPmCandidates();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">New client</h1>
      <ClientForm action={createClientAction} pms={pms} cancelHref="/clients" />
    </div>
  );
}
