import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Building2,
  Gauge,
  Target,
  Inbox,
  LayoutDashboard,
  ListTodo,
  Palette,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Action } from "@/server/auth/permissions";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  permission?: Action;
  /** Shown when the user has ANY of these. */
  anyOf?: Action[];
  /** Phase in which the screen ships; disabled until then. */
  phase?: number;
};

export const NAV: NavItem[] = [
  { href: "/", label: "Command Center", icon: LayoutDashboard },
  { href: "/tasks", label: "Tasks", icon: ListTodo, permission: "task.view" },
  { href: "/clients", label: "Clients", icon: Building2, permission: "client.view" },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, permission: "task.view" },
  { href: "/deliverables", label: "Deliverables", icon: Target, permission: "workload.view" },
  {
    href: "/desk",
    label: "PM Desk",
    icon: Inbox,
    anyOf: ["task.reviewInternal", "task.reviewClient"],
  },
  { href: "/sops", label: "SOPs", icon: ClipboardCheck, permission: "sop.view" },
  { href: "/team", label: "Team", icon: Users, permission: "workload.view", phase: 4 },
  { href: "/reports", label: "Reports", icon: BarChart3, permission: "report.view", phase: 4 },
  { href: "/health", label: "Client Health", icon: Gauge, permission: "health.view", phase: 4 },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings.manage" },
  { href: "/design", label: "Design System", icon: Palette },
];
