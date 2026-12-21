import Link from "next/link";
import { LogOut } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ROLE_LABELS } from "@/server/auth/permissions";
import type { CurrentUser } from "@/server/auth/session";
import { signOutAction } from "@/app/(auth)/login/actions";

export function UserMenu({ user }: { user: CurrentUser }) {
  return (
    <div className="flex items-center gap-3">
      <div className="hidden text-right sm:block">
        <p className="text-fg text-sm font-medium">{user.name}</p>
        <p className="text-fg-subtle text-[11px]">
          {user.roles.map((r) => ROLE_LABELS[r]).join(" · ")}
        </p>
      </div>
      <Link href="/account" aria-label="Your account" className="rounded-full">
        <Avatar user={user} size="md" />
      </Link>
      <form action={signOutAction}>
        <Button variant="ghost" size="icon" aria-label="Sign out" type="submit">
          <LogOut />
        </Button>
      </form>
    </div>
  );
}
