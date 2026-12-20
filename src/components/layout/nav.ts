import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Building2,
  Gauge,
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
  /** Phase in which the screen ships; disabled until then. */
  phase?: number;
};

export const NAV: NavItem[] = [
  { href: "/", label: "Command Center", icon: LayoutDashboard },
  { href: "/tasks", label: "Tasks", icon: ListTodo, phase: 1 },
  { href: "/clients", label: "Clients", icon: Building2, permission: "client.view", phase: 1 },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, phase: 3 },
  { href: "/sops", label: "SOPs", icon: ClipboardCheck, permission: "sop.view", phase: 2 },
  { href: "/team", label: "Team", icon: Users, permission: "workload.view", phase: 4 },
  { href: "/reports", label: "Reports", icon: BarChart3, permission: "report.view", phase: 4 },
  { href: "/health", label: "Client Health", icon: Gauge, permission: "health.view", phase: 4 },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings.manage", phase: 1 },
  { href: "/design", label: "Design System", icon: Palette },
];
