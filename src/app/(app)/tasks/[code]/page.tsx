import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { TaskDetailView } from "@/components/tasks/task-detail";
import { requirePermission } from "@/server/auth/session";
import { DomainError } from "@/server/domain/errors";
import { getTaskDetail } from "@/server/domain/task/queries";

export async function generateMetadata({ params }: PageProps<"/tasks/[code]">) {
  const { code } = await params;
  return { title: code.toUpperCase() };
}

export default async function TaskPage({ params }: PageProps<"/tasks/[code]">) {
  const { code } = await params;
  const user = await requirePermission("task.view");
  const detail = await getTaskDetail(user, code).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link
        href="/tasks"
        className="text-fg-muted hover:text-fg inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" /> Tasks
      </Link>
      <div className="glass rounded-[var(--radius-card)] p-5 sm:p-6">
        <TaskDetailView detail={detail} fullPage />
      </div>
    </div>
  );
}
