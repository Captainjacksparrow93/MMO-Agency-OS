import type { ClientStatus, NoteChannel, Priority, RequestChannel } from "@/generated/prisma/enums";

export const CLIENT_STATUS_LABEL: Record<ClientStatus, string> = {
  ONBOARDING: "Onboarding",
  ACTIVE: "Active",
  PAUSED: "Paused",
  CHURNED: "Churned",
};
export const CLIENT_STATUS_TONE = {
  ONBOARDING: "accent",
  ACTIVE: "success",
  PAUSED: "warning",
  CHURNED: "neutral",
} as const;

export const PRIORITY_LABEL: Record<Priority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

export const REQUEST_CHANNEL_LABEL: Record<RequestChannel, string> = {
  WHATSAPP: "WhatsApp",
  CALL: "Call",
  EMAIL: "Email",
  MEETING: "Meeting",
  INTERNAL: "Internal",
  OTHER: "Other",
};

export const NOTE_CHANNEL_LABEL: Record<NoteChannel, string> = {
  CALL: "Call",
  WHATSAPP: "WhatsApp",
  EMAIL: "Email",
  MEETING: "Meeting",
  OTHER: "Other",
};
