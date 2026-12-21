import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABELS } from "@/server/auth/permissions";
import { requireUser } from "@/server/auth/session";
import { PasswordForm } from "./password-form";
import { NotifySettingsForm } from "@/components/automation/notify-settings";
import { getMyNotifySettings } from "@/server/domain/notify/service";

export const metadata = { title: "Your account" };

export default async function AccountPage() {
  const user = await requireUser();
  const notify = await getMyNotifySettings(user);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-4">
        <Avatar user={user} size="lg" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{user.name}</h1>
          <p className="text-fg-muted text-sm">
            {user.email} · {user.roles.map((r) => ROLE_LABELS[r]).join(", ")}
          </p>
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
        </CardHeader>
        <CardContent>
          <PasswordForm />
        </CardContent>
      </Card>
      <Card id="notifications">
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
        </CardHeader>
        <CardContent>
          <NotifySettingsForm initial={notify} />
        </CardContent>
      </Card>
    </div>
  );
}
