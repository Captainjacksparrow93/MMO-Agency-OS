import { MobileNav } from "@/components/layout/mobile-nav";
import { NAV } from "@/components/layout/nav";
import { SidebarBrand, SidebarNav } from "@/components/layout/sidebar";
import { UserMenu } from "@/components/layout/user-menu";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ToastProvider } from "@/components/ui/toast";
import { NotificationBell } from "@/components/layout/notification-bell";
import { unreadCount } from "@/server/domain/notify/service";
import { CommandPalette, PaletteTrigger } from "@/components/layout/command-palette";
import { can } from "@/server/auth/permissions";
import { requireUser } from "@/server/auth/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const unread = await unreadCount(user.id);
  const allowed = NAV.filter(
    (n) =>
      (!n.permission || can(user, n.permission)) && (!n.anyOf || n.anyOf.some((a) => can(user, a))),
  ).map((n) => n.href);
  return (
    <ToastProvider>
      <div className="flex min-h-dvh">
        <aside className="border-border bg-bg-elevated/60 sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-8 border-r p-4 backdrop-blur-xl lg:flex print:hidden">
          <SidebarBrand />
          <SidebarNav allowed={allowed} />
          <p className="text-fg-subtle mt-auto px-2 font-mono text-[10px]">v1.0 · Phase 5</p>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="border-border bg-bg/70 sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b px-4 backdrop-blur-xl sm:px-6 print:hidden">
            <div className="flex items-center gap-2">
              <MobileNav allowed={allowed} />
              <PaletteTrigger />
            </div>
            <div className="flex items-center gap-1">
              <NotificationBell initialUnread={unread} />
              <ThemeToggle />
              <UserMenu user={user} />
            </div>
          </header>
          <main className="bg-grid flex-1 px-4 py-6 sm:px-6 lg:px-8 print:p-0">{children}</main>
        </div>
      </div>
      <CommandPalette
        allowed={allowed}
        canCreateTask={can(user, "task.create")}
        canCreateClient={can(user, "client.create")}
      />
    </ToastProvider>
  );
}
