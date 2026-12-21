import { z } from "zod";
import { ClientStatus, NoteChannel, SpilloverCountsAgainst } from "@/generated/prisma/enums";
import { optionalDateKey, optionalId, optionalText, optionalUrl } from "./common";

export const CLIENT_LINK_KEYS = {
  drive: ["brandKit", "raw", "finals"],
  social: [
    "instagram",
    "facebook",
    "linkedin",
    "youtube",
    "x",
    "website",
    "adsAccount",
    "brandGuidelines",
  ],
} as const;

export const CLIENT_LINK_LABELS: Record<string, string> = {
  brandKit: "Brand Kit",
  raw: "Raw",
  finals: "Finals",
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  x: "X",
  website: "Website",
  adsAccount: "Ads account",
  brandGuidelines: "Brand guidelines",
};

const links = <K extends readonly string[]>(keys: K) =>
  z.object(
    Object.fromEntries(keys.map((k) => [k, optionalUrl])) as Record<K[number], typeof optionalUrl>,
  );

const base = {
  name: z.string().trim().min(2, "Name is required").max(80),
  logoUrl: optionalUrl,
  industry: optionalText(80),
  status: z.enum(ClientStatus),
  packageDescription: optionalText(300),
  startDate: optionalDateKey,
  driveFolderUrl: optionalUrl,
  driveLinks: links(CLIENT_LINK_KEYS.drive),
  socialLinks: links(CLIENT_LINK_KEYS.social),
  contactName: optionalText(80),
  contactPhone: optionalText(30),
  contactEmail: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.email("Enter a valid email").optional(),
  ),
  executionPmId: optionalId,
  commsPmId: optionalId,
  spilloverCountsAgainst: z.enum(SpilloverCountsAgainst).default("ORIGINAL"),
};

export const CreateClientSchema = z.object({
  ...base,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Client code is exactly 3 letters, e.g. BIO"),
});
export type CreateClientInput = z.infer<typeof CreateClientSchema>;

/** The client code is fixed once created: it's baked into every task code. */
export const UpdateClientSchema = z.object({ clientId: z.string().min(1), ...base });
export type UpdateClientInput = z.infer<typeof UpdateClientSchema>;

export const ClientNoteSchema = z.object({
  clientId: z.string().min(1),
  channel: z.enum(NoteChannel),
  body: z.string().trim().min(2, "Write the note").max(4000),
});
export type ClientNoteInput = z.infer<typeof ClientNoteSchema>;
