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

export const SPILL_REASON_LABEL = {
  CLIENT_INPUTS_MISSING: "Client content/inputs not received",
  CLIENT_APPROVAL_DELAYED: "Client approval delayed",
  MULTIPLE_REVISIONS: "Multiple revisions",
  SHOOT_POSTPONED: "Shoot postponed",
  INTERNAL_CAPACITY: "Internal capacity",
  BRIEF_CHANGED: "Strategy/brief changed by client",
  OTHER: "Other",
} as const;

/** Client-caused vs agency-caused, kept separate for client conversations. */
export const CLIENT_CAUSED_REASONS = new Set([
  "CLIENT_INPUTS_MISSING",
  "CLIENT_APPROVAL_DELAYED",
  "SHOOT_POSTPONED",
  "BRIEF_CHANGED",
]);
