import { getTaskDetail } from "@/server/domain/task/queries";
import { DomainError } from "@/server/domain/errors";
import type { CurrentUser } from "@/server/auth/session";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchX } from "lucide-react";
import { SidePanel } from "./side-panel";
import { TaskDetailView } from "./task-detail";

/**
 * Renders the task side panel when the page URL has ?task=CODE. Any page with
 * task lists (Tasks, Client, Command Center) drops this in.
 */
export async function TaskPanelSlot({
  user,
  code,
  closeHref,
}: {
  user: CurrentUser;
  code: string | undefined;
  closeHref: string;
}) {
  if (!code) return null;
  const detail = await getTaskDetail(user, code).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") return null;
    throw e;
  });
  return (
    <SidePanel closeHref={closeHref} label={`Task ${code}`} key={code}>
      {detail ? (
        <TaskDetailView detail={detail} />
      ) : (
        <EmptyState icon={SearchX} title={`Task ${code} not found`}>
          It may have been cancelled, or you don&apos;t have access.
        </EmptyState>
      )}
    </SidePanel>
  );
}

/** Build "current URL + task=CODE" and "current URL without task" hrefs. */
export function panelHrefs(pathname: string, sp: Record<string, string | string[] | undefined>) {
  const base = new URLSearchParams();
  for (const [k, v] of Object.entries(sp))
    if (typeof v === "string" && k !== "task") base.set(k, v);
  const closeHref = base.toString() ? `${pathname}?${base}` : pathname;
  const hrefFor = (code: string) => {
    const p = new URLSearchParams(base);
    p.set("task", code);
    return `${pathname}?${p}`;
  };
  return { closeHref, hrefFor };
}
