import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePermission } from "@/server/auth/session";
import { listTaskTypes, listUsers } from "@/server/domain/user/service";
import { HealthSettingsForm, TaskTypesTable, UsersTable } from "./settings-client";
import { getHealthConfig } from "@/server/domain/health/service";
import { listWebhooks } from "@/server/domain/webhook/service";
import { AGENT_SCOPES, listAgents } from "@/server/domain/agent/service";
import { AgentsPanel, WebhooksPanel } from "@/components/automation/automation-settings";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requirePermission("settings.manage");
  const [users, types, health, hooks, agents] = await Promise.all([
    listUsers(user),
    listTaskTypes(),
    getHealthConfig(),
    listWebhooks(user),
    listAgents(user),
  ]);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-fg-muted text-sm">
          People and task types. Health weights, holidays, spillover reasons and feature flags
          arrive with the phases that use them.
        </p>
      </div>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>People & roles</CardTitle>
            <CardDescription>
              Personal colours show on every task chip. Deactivate instead of deleting so history
              stays intact.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <UsersTable users={users} meId={user.id} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Client health</CardTitle>
            <CardDescription>
              How much each factor counts, and where green / amber / red start.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <HealthSettingsForm weights={health.weights} thresholds={health.thresholds} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Task types</CardTitle>
        </CardHeader>
        <CardContent>
          <TaskTypesTable
            types={types.map((t) => ({
              code: t.code,
              name: t.name,
              defaultRequiresPublishing: t.defaultRequiresPublishing,
              isSocial: t.isSocial,
              isActive: t.isActive,
            }))}
          />
        </CardContent>
      </Card>
      <Card id="webhooks">
        <CardHeader>
          <div>
            <CardTitle>Webhooks (n8n)</CardTitle>
            <CardDescription>
              Outbound events: task changes, notifications and digests for WhatsApp/email, health
              changes.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <WebhooksPanel hooks={hooks} />
        </CardContent>
      </Card>
      <Card id="api">
        <CardHeader>
          <div>
            <CardTitle>API keys & agents</CardTitle>
            <CardDescription>
              REST API at <code className="font-mono">/api/v1</code> (open it for the endpoint list
              and JSON schemas).
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <AgentsPanel agents={agents} scopes={AGENT_SCOPES} />
        </CardContent>
      </Card>
    </div>
  );
}
