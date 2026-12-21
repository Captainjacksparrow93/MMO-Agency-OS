/**
 * Monk OS seed — realistic demo data (PLAN §13).
 *
 *   pnpm db:seed            (runs with Node's built-in TypeScript support)
 *
 * WIPES all data first. Refuses to run when NODE_ENV=production unless
 * SEED_ALLOW_PRODUCTION=1 is set (used once to load the demo onto Neon).
 *
 * Every seeded user logs in with password `monk123` (dev only — change it).
 */
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import type {
  Platform,
  Priority,
  RequestChannel,
  Role,
  SpilloverReason,
  TaskStatus,
} from "../src/generated/prisma/enums.ts";
import { formatTaskCode, formatTaskTitle } from "../src/server/domain/task/codes.ts";
import {
  addDays,
  daysInMonth,
  fromDateKey,
  monthKey,
  todayKey,
  weekday,
  yymm,
} from "../src/lib/date.ts";

try {
  process.loadEnvFile();
} catch {
  /* env injected */
}

if (process.env.NODE_ENV === "production" && process.env.SEED_ALLOW_PRODUCTION !== "1") {
  console.error(
    "Refusing to seed with NODE_ENV=production (set SEED_ALLOW_PRODUCTION=1 to override).",
  );
  process.exit(1);
}

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

// Deterministic PRNG so every seed produces the same data.
let s = 20260101;
const rand = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;
const chance = (p: number) => rand() < p;

// Override for any internet-reachable database: SEED_PASSWORD="<strong password>".
const PASSWORD = process.env.SEED_PASSWORD || "monk123";
const DOMAIN = "monkmediaone.test";
const TODAY = todayKey();
const THIS_MONTH = monthKey(TODAY);
const prevMonth = (m: string) => {
  const [y, mm] = m.split("-").map(Number) as [number, number];
  return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, "0")}`;
};
const nextMonth = (m: string) => {
  const [y, mm] = m.split("-").map(Number) as [number, number];
  return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
};
const MONTHS = [prevMonth(THIS_MONTH), THIS_MONTH, nextMonth(THIS_MONTH)];

async function wipe() {
  // Order matters for FKs.
  await db.$transaction([
    db.taskChecklistItem.deleteMany(),
    db.notification.deleteMany(),
    db.webhookDelivery.deleteMany(),
    db.webhook.deleteMany(),
    db.checklistFailure.deleteMany(),
    db.comment.deleteMany(),
    db.taskFile.deleteMany(),
    db.taskCollaborator.deleteMany(),
    db.task.deleteMany(),
    db.taskCodeCounter.deleteMany(),
    db.deliverableLine.deleteMany(),
    db.deliverablePlan.deleteMany(),
    db.sopVersion.deleteMany(),
    db.sopItem.deleteMany(),
    db.sop.deleteMany(),
    db.taskTemplate.deleteMany(),
    db.clientHealthSnapshot.deleteMany(),
    db.report.deleteMany(),
    db.clientNote.deleteMany(),
    db.client.deleteMany(),
    db.activityLog.deleteMany(),
    db.domainEvent.deleteMany(),
    db.agent.deleteMany(),
    db.user.deleteMany(),
    db.taskType.deleteMany(),
    db.setting.deleteMany(),
  ]);
}

// ── Reference data ──────────────────────────────────────────

const TASK_TYPES = [
  { code: "PS", name: "Post", defaultRequiresPublishing: true, isSocial: true },
  { code: "RL", name: "Reel", defaultRequiresPublishing: true, isSocial: true },
  { code: "ST", name: "Story", defaultRequiresPublishing: true, isSocial: true },
  { code: "CR", name: "Carousel", defaultRequiresPublishing: true, isSocial: true },
  { code: "AD", name: "Ad Creative", defaultRequiresPublishing: false, isSocial: true },
  { code: "VS", name: "Video Shoot", defaultRequiresPublishing: false, isSocial: false },
  { code: "WB", name: "Website", defaultRequiresPublishing: false, isSocial: false },
  { code: "RP", name: "Report", defaultRequiresPublishing: false, isSocial: false },
  { code: "OT", name: "Other", defaultRequiresPublishing: false, isSocial: false },
] as const;
const TYPE_NAME = Object.fromEntries(TASK_TYPES.map((t) => [t.code, t.name])) as Record<
  string,
  string
>;
const TYPE_PUBLISH = Object.fromEntries(
  TASK_TYPES.map((t) => [t.code, t.defaultRequiresPublishing]),
) as Record<string, boolean>;

const USERS: {
  key: string;
  name: string;
  roles: Role[];
  colour: string;
  title: string;
  limit?: number;
}[] = [
  { key: "admin", name: "Monk Admin", roles: ["ADMIN"], colour: "#38bdf8", title: "Founder" },
  {
    key: "pmexec",
    name: "Riya",
    roles: ["PM_EXECUTION"],
    colour: "#c084fc",
    title: "PM · Execution",
    limit: 10,
  },
  {
    key: "pmcomms",
    name: "Karan",
    roles: ["PM_CLIENT_COMMS"],
    colour: "#fb923c",
    title: "PM · Client Communication",
    limit: 10,
  },
  {
    key: "pranjal",
    name: "Pranjal",
    roles: ["TEAM_MEMBER"],
    colour: "#22d3ee",
    title: "Graphic Designer",
  },
  {
    key: "bhavik",
    name: "Bhavik",
    roles: ["TEAM_MEMBER"],
    colour: "#a78bfa",
    title: "Video Editor",
  },
  {
    key: "ayush",
    name: "Ayush",
    roles: ["TEAM_MEMBER"],
    colour: "#f472b6",
    title: "Motion Designer",
  },
  {
    key: "sarvesh",
    name: "Sarvesh",
    roles: ["TEAM_MEMBER"],
    colour: "#fbbf24",
    title: "Content Writer",
  },
  {
    key: "bhargavi",
    name: "Bhargavi",
    roles: ["TEAM_MEMBER"],
    colour: "#4ade80",
    title: "Social Media Executive",
  },
];

// Who usually does which type of work.
const TYPE_OWNERS: Record<string, string[]> = {
  PS: ["pranjal", "bhargavi"],
  CR: ["pranjal", "bhargavi"],
  ST: ["bhargavi", "pranjal"],
  RL: ["bhavik", "ayush"],
  AD: ["ayush", "pranjal"],
  VS: ["bhavik"],
  WB: ["sarvesh"],
  RP: ["sarvesh"],
  OT: ["sarvesh", "bhargavi"],
};

type Line = { platform: Platform | null; type: string; qty: number; weekdays?: number[] };

const CLIENTS: {
  name: string;
  code: string;
  industry: string;
  pkg: string;
  contact: string;
  lines: Line[];
  instructions: { text: string; types?: string[] }[];
  topics: string[];
}[] = [
  {
    name: "Biotane",
    code: "BIO",
    industry: "Skincare",
    pkg: "Growth — IG + LinkedIn, 12 posts · 8 reels · 15 stories / month",
    contact: "Neha (Brand Manager)",
    lines: [
      { platform: "INSTAGRAM", type: "PS", qty: 12, weekdays: [1, 3, 5] },
      { platform: "INSTAGRAM", type: "RL", qty: 8, weekdays: [2, 6] },
      { platform: "INSTAGRAM", type: "ST", qty: 15 },
      { platform: "LINKEDIN", type: "PS", qty: 4, weekdays: [4] },
      { platform: null, type: "RP", qty: 1 },
    ],
    instructions: [
      { text: "Never use red in Biotane creatives" },
      { text: "Always add the dermatologist disclaimer line at the end of the caption" },
      { text: "Logo bottom-right only, 8% of width" },
      { text: "No faces in reel thumbnails", types: ["RL"] },
    ],
    topics: [
      "Winter skincare routine",
      "Vitamin C myths",
      "SPF every day",
      "Customer review spotlight",
      "Night repair serum",
      "Ingredient deep-dive: niacinamide",
      "Glow in 7 days",
      "Behind the lab",
    ],
  },
  {
    name: "Amazone",
    code: "AMZ",
    industry: "D2C Home Decor",
    pkg: "Performance — IG + Meta Ads, 10 posts · 6 reels · 8 ad creatives",
    contact: "Rohit (Founder)",
    lines: [
      { platform: "INSTAGRAM", type: "PS", qty: 10, weekdays: [1, 3, 5] },
      { platform: "INSTAGRAM", type: "RL", qty: 6, weekdays: [2, 6] },
      { platform: "META_ADS", type: "AD", qty: 8 },
      { platform: null, type: "RP", qty: 1 },
    ],
    instructions: [
      { text: "Show price in ₹ with 'onwards' — never a single fixed price" },
      { text: "Use only lifestyle shots from the approved shoot folder" },
      { text: "Ad creatives: headline under 40 characters", types: ["AD"] },
    ],
    topics: [
      "Festive living room makeover",
      "Under ₹999 picks",
      "Bedroom refresh",
      "New arrivals",
      "Customer homes",
      "Styling a console table",
      "Weekend sale",
    ],
  },
  {
    name: "Sprout Organics",
    code: "SPR",
    industry: "Organic Food",
    pkg: "Starter — IG only, 8 posts · 4 reels · 4 carousels",
    contact: "Meera (Marketing Lead)",
    lines: [
      { platform: "INSTAGRAM", type: "PS", qty: 8, weekdays: [2, 5] },
      { platform: "INSTAGRAM", type: "RL", qty: 4, weekdays: [6] },
      { platform: "INSTAGRAM", type: "CR", qty: 4, weekdays: [3] },
      { platform: null, type: "RP", qty: 1 },
    ],
    instructions: [
      { text: "Every food visual must show the FSSAI-certified pack at least once" },
      { text: "Tone: warm and family-first; no fear-based health claims" },
    ],
    topics: [
      "Millet breakfast bowls",
      "Farm to pantry",
      "Recipe week",
      "Kids' tiffin ideas",
      "Why cold-pressed oil",
      "Monsoon immunity",
    ],
  },
  {
    name: "Kaveri Jewels",
    code: "KAV",
    industry: "Jewellery",
    pkg: "Premium — IG + YouTube, 10 posts · 6 reels · 1 shoot",
    contact: "Mr. Soni (Owner)",
    lines: [
      { platform: "INSTAGRAM", type: "PS", qty: 10, weekdays: [1, 4] },
      { platform: "INSTAGRAM", type: "RL", qty: 6, weekdays: [3, 6] },
      { platform: "YOUTUBE", type: "RL", qty: 2 },
      { platform: null, type: "VS", qty: 1 },
      { platform: null, type: "RP", qty: 1 },
    ],
    instructions: [
      { text: "Gold tone must be colour-corrected to the brand reference swatch" },
      { text: "Always mention BIS hallmark in caption for gold pieces" },
      { text: "Watermark on all product close-ups" },
    ],
    topics: [
      "Bridal collection",
      "Daily-wear gold",
      "Dhanteras offer",
      "Temple jewellery",
      "Craftsmanship story",
      "Gift under ₹25k",
    ],
  },
  {
    name: "UrbanNest Realty",
    code: "URB",
    industry: "Real Estate",
    pkg: "Leads — IG + LinkedIn + Meta Ads, 8 posts · 4 reels · 6 ads",
    contact: "Ankit (Sales Head)",
    lines: [
      { platform: "INSTAGRAM", type: "PS", qty: 8, weekdays: [1, 4] },
      { platform: "INSTAGRAM", type: "RL", qty: 4, weekdays: [6] },
      { platform: "LINKEDIN", type: "PS", qty: 4, weekdays: [2] },
      { platform: "META_ADS", type: "AD", qty: 6 },
      { platform: null, type: "WB", qty: 1 },
      { platform: null, type: "RP", qty: 1 },
    ],
    instructions: [
      { text: "RERA number must appear on every creative" },
      { text: "Never promise returns or appreciation percentages" },
    ],
    topics: [
      "3BHK walkthrough",
      "Site progress update",
      "Location advantages",
      "Home loan tips",
      "Amenities tour",
      "Possession timeline",
    ],
  },
];

const STANDARD_SOPS: {
  title: string;
  types: string[];
  platforms?: Platform[];
  items: { text: string; required?: boolean; phase?: "SUBMIT" | "REVIEW" }[];
}[] = [
  {
    title: "Post SOP",
    types: ["PS"],
    items: [
      { text: "Exported at 1080×1350 (or 1080×1080)" },
      { text: "Brand fonts and colours used" },
      { text: "Caption spell-checked (Grammarly / proofread)" },
      { text: "Hashtag set added from the client bank" },
      { text: "File named with task code" },
      { text: "Uploaded to client Drive → Finals folder" },
      { text: "Alt text written", required: false },
      { text: "Matches the brief", phase: "REVIEW" },
      { text: "Client instructions followed", phase: "REVIEW" },
    ],
  },
  {
    title: "Reel SOP – Instagram",
    types: ["RL"],
    platforms: ["INSTAGRAM", "YOUTUBE"],
    items: [
      { text: "Exported in 1080×1920, 30fps+" },
      { text: "Safe zones checked for captions and UI overlays" },
      { text: "Hook in the first 2 seconds" },
      { text: "Subtitles burned in and proofread" },
      { text: "Audio is licensed / from the platform library" },
      { text: "Cover/thumbnail designed" },
      { text: "File named with task code" },
      { text: "Uploaded to client Drive → Finals folder" },
      { text: "Trending audio suggestion added", required: false },
      { text: "Matches the brief", phase: "REVIEW" },
      { text: "Client instructions followed", phase: "REVIEW" },
    ],
  },
  {
    title: "Story SOP",
    types: ["ST"],
    items: [
      { text: "Exported in 1080×1920" },
      { text: "Interactive sticker (poll / link / question) added where relevant" },
      { text: "Brand fonts used" },
      { text: "File named with task code" },
    ],
  },
  {
    title: "Carousel SOP",
    types: ["CR"],
    items: [
      { text: "All slides exported at 1080×1350, consistent grid" },
      { text: "Slide 1 hook, last slide CTA" },
      { text: "Caption spell-checked" },
      { text: "Hashtag set added" },
      { text: "File named with task code" },
      { text: "Uploaded to client Drive → Finals folder" },
      { text: "Matches the brief", phase: "REVIEW" },
    ],
  },
  {
    title: "Ad Creative SOP – Meta",
    types: ["AD"],
    platforms: ["META_ADS"],
    items: [
      { text: "Sizes exported: 1:1, 4:5, 9:16" },
      { text: "Text covers under 20% of the image" },
      { text: "Primary text, headline and CTA written" },
      { text: "Landing page URL checked with UTM" },
      { text: "Policy check: no restricted claims" },
      { text: "Matches the brief", phase: "REVIEW" },
    ],
  },
  {
    title: "Video Shoot SOP",
    types: ["VS"],
    items: [
      { text: "Shot list approved by PM" },
      { text: "Props and location confirmed with client" },
      { text: "Raw footage backed up to Drive → Raw folder same day" },
      { text: "Shoot notes shared in client thread" },
    ],
  },
  {
    title: "Website Change SOP",
    types: ["WB"],
    items: [
      { text: "Change tested on mobile and desktop" },
      { text: "Backup taken before change" },
      { text: "Client sign-off screenshot attached" },
    ],
  },
  {
    title: "Monthly Report SOP",
    types: ["RP"],
    items: [
      { text: "All published links verified" },
      { text: "Numbers pulled from platform insights (not estimates)" },
      { text: "Spillovers explained with reasons" },
      { text: "Exported as PDF with Monk Media One branding" },
    ],
  },
];

const SPILL_REASONS: SpilloverReason[] = [
  "CLIENT_INPUTS_MISSING",
  "CLIENT_APPROVAL_DELAYED",
  "MULTIPLE_REVISIONS",
  "SHOOT_POSTPONED",
  "INTERNAL_CAPACITY",
  "BRIEF_CHANGED",
];

/** Spread `qty` dates across a month, honouring preferred weekdays when given. */
function spreadDates(month: string, qty: number, weekdays?: number[]): string[] {
  const days = daysInMonth(month);
  const all = Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const pool = weekdays?.length
    ? all.filter((d) => weekdays.includes(weekday(d)))
    : all.filter((d) => weekday(d) !== 0);
  const src = pool.length >= qty ? pool : all;
  return Array.from({ length: qty }, (_, i) => src[Math.floor((i * src.length) / qty)]!);
}

/** Decide a realistic status from where the due date sits relative to today. */
function statusFor(due: string, requiresPublishing: boolean): TaskStatus {
  const diff = (fromDateKey(due).getTime() - fromDateKey(TODAY).getTime()) / 86400000;
  if (diff < -10) {
    if (chance(0.14)) return pick(["IN_PROGRESS", "IN_REVIEW", "REVISION", "ON_HOLD"] as const); // stuck → overdue / spillover
    return requiresPublishing ? (chance(0.55) ? "COMPLETED" : "PUBLISHED") : "COMPLETED";
  }
  if (diff < -2) {
    if (chance(0.2)) return pick(["IN_REVIEW", "REVISION", "ON_HOLD", "IN_PROGRESS"] as const);
    return requiresPublishing
      ? pick(["PUBLISHED", "PUBLISHED", "SCHEDULED", "COMPLETED"] as const)
      : pick(["COMPLETED", "APPROVED"] as const);
  }
  if (diff <= 2)
    return pick([
      "IN_PROGRESS",
      "IN_REVIEW",
      "IN_REVIEW",
      "REVISION",
      "APPROVED",
      "SCHEDULED",
      "TODO",
    ] as const);
  if (diff <= 9)
    return pick(["TODO", "TODO", "IN_PROGRESS", "IN_PROGRESS", "IN_REVIEW", "APPROVED"] as const);
  return chance(0.88) ? "TODO" : "IN_PROGRESS";
}

const ORDER: TaskStatus[] = [
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "REVISION",
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
  "COMPLETED",
];
const atLeast = (s: TaskStatus, min: TaskStatus) =>
  s !== "ON_HOLD" && ORDER.indexOf(s) >= ORDER.indexOf(min);

async function main() {
  const t0 = Date.now();
  console.log(`Seeding Monk OS (today ${TODAY}, months ${MONTHS.join(", ")})…`);
  await wipe();

  await db.taskType.createMany({ data: TASK_TYPES.map((t, i) => ({ ...t, order: i })) });

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const users: Record<string, { id: string; name: string }> = {};
  for (const u of USERS) {
    const created = await db.user.create({
      data: {
        name: u.name,
        email: `${u.key === "pmexec" ? "riya" : u.key === "pmcomms" ? "karan" : u.key}@${DOMAIN}`,
        passwordHash,
        roles: u.roles,
        colour: u.colour,
        title: u.title,
        dailyTaskLimit: u.limit ?? 6,
      },
    });
    users[u.key] = created;
  }

  await db.setting.createMany({
    data: [
      {
        key: "health.weights",
        value: {
          onTime: 30,
          completion: 20,
          overdue: 15,
          revisionRate: 10,
          approvalTurnaround: 10,
          spillovers: 5,
          manualRating: 10,
        },
      },
      { key: "health.thresholds", value: { green: 80, amber: 60 } },
      {
        key: "holidays",
        value: [
          "2026-01-14",
          "2026-01-26",
          "2026-03-04",
          "2026-08-15",
          "2026-10-02",
          "2026-11-08",
          "2026-12-25",
          "2027-01-14",
          "2027-01-26",
        ],
      },
      { key: "rhythm.defaults", value: { PS: [1, 3, 5], RL: [2, 6], CR: [3], ST: [] } },
      {
        key: "spillover.reasons",
        value: {
          CLIENT_INPUTS_MISSING: {
            label: "Client content/inputs not received",
            clientCaused: true,
          },
          CLIENT_APPROVAL_DELAYED: { label: "Client approval delayed", clientCaused: true },
          MULTIPLE_REVISIONS: { label: "Multiple revisions", clientCaused: false },
          SHOOT_POSTPONED: { label: "Shoot postponed", clientCaused: true },
          INTERNAL_CAPACITY: { label: "Internal capacity", clientCaused: false },
          BRIEF_CHANGED: { label: "Strategy/brief changed by client", clientCaused: true },
          OTHER: { label: "Other", clientCaused: false },
        },
      },
      { key: "workload.defaultDailyLimit", value: 6 },
      { key: "featureFlags", value: { agents: false, postiz: false, commandPalette: false } },
    ],
  });

  // Standard SOPs (+ version 1 snapshots)
  type SopRef = {
    id: string;
    kind: "STANDARD" | "CLIENT";
    clientId: string | null;
    types: string[];
    platforms: Platform[];
    items: {
      id: string;
      text: string;
      isRequired: boolean;
      order: number;
      phase: "SUBMIT" | "REVIEW";
    }[];
  };
  const sops: SopRef[] = [];
  for (const sop of STANDARD_SOPS) {
    const created = await db.sop.create({
      data: {
        kind: "STANDARD",
        title: sop.title,
        taskTypes: sop.types,
        platforms: sop.platforms ?? [],
        items: {
          create: sop.items.map((it, i) => ({
            text: it.text,
            isRequired: it.required ?? true,
            order: i,
            phase: it.phase ?? "SUBMIT",
          })),
        },
      },
      include: { items: true },
    });
    await db.sopVersion.create({
      data: {
        sopId: created.id,
        version: 1,
        snapshot: created as never,
        changedById: users.pmexec!.id,
      },
    });
    sops.push({
      id: created.id,
      kind: "STANDARD",
      clientId: null,
      types: created.taskTypes,
      platforms: created.platforms,
      items: created.items,
    });
  }

  const counters = new Map<string, number>();
  const nextSeq = (clientId: string, ym: string, type: string) => {
    const k = `${clientId}|${ym}|${type}`;
    const n = (counters.get(k) ?? 0) + 1;
    counters.set(k, n);
    return n;
  };

  let taskCount = 0;
  let spilledCount = 0;
  let adhocCount = 0;

  for (const [ci, c] of CLIENTS.entries()) {
    const client = await db.client.create({
      data: {
        name: c.name,
        code: c.code,
        industry: c.industry,
        packageDescription: c.pkg,
        startDate: fromDateKey(`${prevMonth(prevMonth(THIS_MONTH))}-01`),
        status: "ACTIVE",
        contactName: c.contact,
        contactPhone: `+91 98${String(25000000 + ci * 1111111).slice(0, 8)}`,
        contactEmail: `marketing@${c.code.toLowerCase()}.example`,
        driveFolderUrl: `https://drive.google.com/drive/folders/${c.code}-ROOT`,
        driveLinks: {
          brandKit: `https://drive.google.com/drive/folders/${c.code}-BRAND`,
          raw: `https://drive.google.com/drive/folders/${c.code}-RAW`,
          finals: `https://drive.google.com/drive/folders/${c.code}-FINALS`,
        },
        socialLinks: {
          instagram: `https://instagram.com/${c.name.toLowerCase().replace(/\s+/g, "")}`,
          website: `https://${c.code.toLowerCase()}.example`,
        },
        executionPmId: users.pmexec!.id,
        commsPmId: users.pmcomms!.id,
        spilloverCountsAgainst: ci === 2 ? "NEW" : "ORIGINAL",
      },
    });

    // Client Instructions SOP
    const ci_sop = await db.sop.create({
      data: {
        kind: "CLIENT",
        clientId: client.id,
        title: `${c.name} — Client Instructions`,
        taskTypes: [],
        platforms: [],
        items: {
          create: c.instructions
            .filter((i) => !i.types)
            .map((it, i) => ({ text: it.text, order: i })),
        },
      },
      include: { items: true },
    });
    await db.sopVersion.create({
      data: {
        sopId: ci_sop.id,
        version: 1,
        snapshot: ci_sop as never,
        changedById: users.pmcomms!.id,
      },
    });
    sops.push({
      id: ci_sop.id,
      kind: "CLIENT",
      clientId: client.id,
      types: [],
      platforms: [],
      items: ci_sop.items,
    });
    const scoped = c.instructions.filter((i) => i.types);
    if (scoped.length) {
      const sc = await db.sop.create({
        data: {
          kind: "CLIENT",
          clientId: client.id,
          title: `${c.name} — ${scoped[0]!.types!.map((t) => TYPE_NAME[t]).join(", ")} instructions`,
          taskTypes: scoped[0]!.types!,
          platforms: [],
          items: { create: scoped.map((it, i) => ({ text: it.text, order: i })) },
        },
        include: { items: true },
      });
      await db.sopVersion.create({
        data: { sopId: sc.id, version: 1, snapshot: sc as never, changedById: users.pmcomms!.id },
      });
      sops.push({
        id: sc.id,
        kind: "CLIENT",
        clientId: client.id,
        types: sc.taskTypes,
        platforms: [],
        items: sc.items,
      });
    }

    await db.clientNote.createMany({
      data: [
        {
          clientId: client.id,
          authorId: users.pmcomms!.id,
          channel: "CALL",
          body: `Monthly plan walkthrough with ${c.contact}. Approved topics for next month.`,
        },
        {
          clientId: client.id,
          authorId: users.pmcomms!.id,
          channel: "WHATSAPP",
          body: "Shared drafts for approval. Waiting on product photos.",
        },
      ],
    });

    // Plans + regular tasks for each month (scaled down so the demo stays ~200 tasks)
    for (const month of MONTHS) {
      const plan = await db.deliverablePlan.create({
        data: {
          clientId: client.id,
          month,
          isDefault: month === THIS_MONTH,
          isLocked: month < THIS_MONTH,
          lines: {
            create: c.lines.map((l) => ({
              platform: l.platform,
              typeCode: l.type,
              quantity: l.qty,
              rhythm: l.weekdays ? { weekdays: l.weekdays } : undefined,
            })),
          },
        },
        include: { lines: true },
      });

      for (const line of plan.lines) {
        const src = c.lines.find((l) => l.type === line.typeCode && l.platform === line.platform)!;
        // ~35% of planned volume as tasks, minimum 1, keeps the dataset readable (~200 tasks).
        const qty = Math.max(1, Math.round(line.quantity * 0.42));
        const dates = spreadDates(month, qty, src.weekdays);
        for (const due of dates) {
          const ym = yymm(due);
          const seq = nextSeq(client.id, ym, line.typeCode);
          const requiresPublishing = TYPE_PUBLISH[line.typeCode] ?? false;
          let status = statusFor(due, requiresPublishing);
          if (!requiresPublishing && (status === "SCHEDULED" || status === "PUBLISHED"))
            status = "COMPLETED";
          const topic = line.typeCode === "RP" ? `${month} performance report` : pick(c.topics);
          const assigneeKey = pick(TYPE_OWNERS[line.typeCode] ?? ["sarvesh"]);
          const publishDate = requiresPublishing ? due : null;
          const dueDate = requiresPublishing ? addDays(due, -2) : due;

          // Spillover: some unfinished tasks from last month moved into this month.
          let spill: { reason: SpilloverReason; original: string; newDue: string } | null = null;
          if (month < THIS_MONTH && (!atLeast(status, "PUBLISHED") || chance(0.12))) {
            spill = {
              reason: pick(SPILL_REASONS),
              original: dueDate,
              newDue: addDays(TODAY, Math.floor(rand() * 8) - 3),
            };
          }
          const finalDue = spill ? spill.newDue : dueDate;
          if (spill)
            status = pick(["IN_PROGRESS", "IN_REVIEW", "REVISION", "ON_HOLD", "TODO"] as const);

          const reviewStage =
            status === "IN_REVIEW" ? (chance(0.55) ? "INTERNAL" : "CLIENT") : null;
          const revisionSource =
            status === "REVISION" ? (chance(0.6) ? "INTERNAL" : "CLIENT") : null;
          const revisionCount =
            status === "REVISION"
              ? 1 + Math.floor(rand() * 2)
              : atLeast(status, "APPROVED") && chance(0.25)
                ? 1
                : 0;
          const scheduledAt =
            status === "SCHEDULED" || atLeast(status, "PUBLISHED")
              ? new Date(`${publishDate ?? due}T13:30:00.000Z`)
              : null;
          const priority: Priority = chance(0.08)
            ? "URGENT"
            : chance(0.2)
              ? "HIGH"
              : chance(0.15)
                ? "LOW"
                : "MEDIUM";

          const task = await db.task.create({
            data: {
              code: formatTaskCode({ clientCode: c.code, yymm: ym, typeCode: line.typeCode, seq }),
              clientId: client.id,
              kind: "REGULAR",
              deliverableLineId: line.id,
              title: formatTaskTitle({
                clientName: c.name,
                platform: line.platform,
                typeName: TYPE_NAME[line.typeCode]!,
                seq,
                topic,
              }),
              topic,
              typeCode: line.typeCode,
              platform: line.platform,
              priority,
              status,
              reviewStage,
              revisionSource,
              statusBeforeHold: status === "ON_HOLD" ? "IN_PROGRESS" : null,
              onHoldReason:
                status === "ON_HOLD"
                  ? pick([
                      "Waiting on client product photos",
                      "Shoot postponed by client",
                      "Client reviewing strategy",
                    ])
                  : null,
              assigneeId: users[assigneeKey]!.id,
              dueDate: fromDateKey(finalDue),
              dueTime: chance(0.5) ? pick(["11:00", "13:00", "16:00", "18:00"]) : null,
              publishDate: publishDate
                ? fromDateKey(spill ? addDays(finalDue, 2) : publishDate)
                : null,
              scheduledAt,
              originalDueDate: spill ? fromDateKey(spill.original) : null,
              requiresPublishing,
              brief: `${TYPE_NAME[line.typeCode]} for ${c.name} on "${topic}". Follow the brand kit and the client instructions panel.`,
              caption:
                requiresPublishing && atLeast(status, "IN_REVIEW")
                  ? `${topic} ✨ — crafted for ${c.name}.`
                  : null,
              hashtags:
                requiresPublishing && atLeast(status, "IN_REVIEW")
                  ? `#${c.name.replace(/\s+/g, "")} #MonkMediaOne`
                  : null,
              publishedUrl:
                atLeast(status, "PUBLISHED") && requiresPublishing
                  ? `https://instagram.com/p/${c.code}${ym}${line.typeCode}${seq}`
                  : null,
              revisionCount,
              spilloverCount: spill ? 1 : 0,
              spilloverReason: spill?.reason,
              spilledFromMonth: spill ? month : null,
              isOverdue: !atLeast(status, "PUBLISHED") && finalDue < TODAY,
              createdByType: "USER",
              createdById: users.pmexec!.id,
            },
          });
          taskCount++;
          if (spill) spilledCount++;

          await seedChecklist(
            task.id,
            client.id,
            line.typeCode,
            line.platform,
            status,
            users[assigneeKey]!.id,
          );
          await db.activityLog.create({
            data: {
              entityType: "task",
              entityId: task.id,
              actorType: "SYSTEM",
              actorId: null,
              action: "task.created",
              toStatus: "TODO",
              data: { source: "seed" },
            },
          });
          if (spill) {
            await db.activityLog.create({
              data: {
                entityType: "task",
                entityId: task.id,
                actorType: "USER",
                actorId: users.pmexec!.id,
                action: "task.spilled",
                data: { reason: spill.reason, from: spill.original, to: spill.newDue },
                note: "Moved during month-end review",
              },
            });
          }
        }
      }
    }

    // Ad-hoc tasks for this client (this month and last)
    const adhocTopics = [
      "Urgent festive post",
      "Website banner change",
      "Product launch teaser",
      "Event coverage stories",
      "Pitch deck refresh",
      "Client favour: WhatsApp creative",
    ];
    for (let i = 0; i < 4; i++) {
      const month = i === 0 ? prevMonth(THIS_MONTH) : THIS_MONTH;
      const day = String(3 + Math.floor(rand() * 24)).padStart(2, "0");
      const due = `${month}-${day}`;
      const ym = yymm(due);
      const seq = nextSeq(client.id, ym, "AH");
      const topic = pick(adhocTopics);
      const typeCode = topic.includes("Website")
        ? "WB"
        : topic.includes("deck")
          ? "OT"
          : topic.includes("stories")
            ? "ST"
            : "PS";
      const requiresPublishing = TYPE_PUBLISH[typeCode] ?? false;
      let status = statusFor(due, requiresPublishing);
      if (!requiresPublishing && (status === "SCHEDULED" || status === "PUBLISHED"))
        status = "COMPLETED";
      const assigneeKey = pick(TYPE_OWNERS[typeCode]!);
      const task = await db.task.create({
        data: {
          code: formatTaskCode({ clientCode: c.code, yymm: ym, typeCode: "AH", seq }),
          clientId: client.id,
          kind: "ADHOC",
          title: `${c.name} · Ad-hoc #${seq} — ${topic}`,
          topic,
          typeCode,
          platform: requiresPublishing ? "INSTAGRAM" : null,
          priority: chance(0.5) ? "URGENT" : "HIGH",
          status,
          reviewStage: status === "IN_REVIEW" ? "INTERNAL" : null,
          revisionSource: status === "REVISION" ? "CLIENT" : null,
          statusBeforeHold: status === "ON_HOLD" ? "IN_PROGRESS" : null,
          onHoldReason: status === "ON_HOLD" ? "Waiting on client copy" : null,
          assigneeId: users[assigneeKey]!.id,
          dueDate: fromDateKey(due),
          publishDate: requiresPublishing ? fromDateKey(due) : null,
          scheduledAt:
            status === "SCHEDULED" || atLeast(status, "PUBLISHED")
              ? new Date(`${due}T12:30:00.000Z`)
              : null,
          requiresPublishing,
          brief: `Ad-hoc request: ${topic}.`,
          publishedUrl:
            atLeast(status, "PUBLISHED") && requiresPublishing
              ? `https://instagram.com/p/${c.code}${ym}AH${seq}`
              : null,
          isOverdue: !atLeast(status, "PUBLISHED") && due < TODAY,
          requestedBy: c.contact,
          requestChannel: pick(["WHATSAPP", "CALL", "EMAIL", "MEETING"] as RequestChannel[]),
          isBillable: chance(0.5),
          estimatedHours: [1, 2, 3, 4, 6][Math.floor(rand() * 5)]!,
          adhocReason: "Outside the monthly plan — requested by client",
          createdByType: "USER",
          createdById: users.pmcomms!.id,
        },
      });
      taskCount++;
      adhocCount++;
      await seedChecklist(
        task.id,
        client.id,
        typeCode,
        task.platform,
        status,
        users[assigneeKey]!.id,
      );
    }
  }

  // Persist code counters so new tasks continue the sequences.
  await db.taskCodeCounter.createMany({
    data: [...counters.entries()].map(([k, last]) => {
      const [clientId, ym, typeCode] = k.split("|") as [string, string, string];
      return { clientId, yymm: ym, typeCode, last };
    }),
  });

  // A few comments for realism
  const sample = await db.task.findMany({
    where: { status: { in: ["REVISION", "IN_REVIEW"] } },
    take: 12,
    select: { id: true, assigneeId: true },
  });
  for (const t of sample) {
    await db.comment.create({
      data: {
        taskId: t.id,
        authorId: users.pmexec!.id,
        body: "Please tighten the hook and re-check the client instructions panel.",
      },
    });
  }

  // ── Phase 2: client hand-off, failure history, one SOP update ──
  // Client-stage reviews: most already sent to the client a few days ago.
  const clientStage = await db.task.findMany({
    where: { status: "IN_REVIEW", reviewStage: "CLIENT" },
    select: { id: true },
  });
  for (const t of clientStage) {
    if (!chance(0.65)) continue;
    const daysAgo = Math.floor(rand() * 5);
    await db.task.update({
      where: { id: t.id },
      data: {
        sentToClientAt: new Date(fromDateKey(addDays(TODAY, -daysAgo)).getTime() + 6 * 3600_000),
      },
    });
  }
  // Failure history: tasks that went through internal revision failed some items.
  const revised = await db.task.findMany({
    where: {
      OR: [{ revisionCount: { gt: 0 }, revisionSource: "INTERNAL" }, { status: "REVISION" }],
    },
    select: {
      id: true,
      dueDate: true,
      checklist: {
        select: { id: true, sopItemId: true, sopKind: true, textSnapshot: true, phase: true },
      },
    },
  });
  const notes = [
    "Logo placement off",
    "Caption missing the CTA",
    "Safe zones ignored on the cover",
    "Wrong brand font",
    "Client rule missed",
  ];
  for (const t of revised) {
    const items = t.checklist.filter((c) => c.phase === "SUBMIT");
    if (!items.length) continue;
    // Bias towards a few "usual suspects" so the most-failed list tells a story.
    const weighted = items.filter((c) =>
      /safe zone|caption|font|logo|red|disclaimer|hook/i.test(c.textSnapshot),
    );
    const pool = weighted.length && chance(0.7) ? weighted : items;
    const n = chance(0.35) ? 2 : 1;
    const due = fromDateKey(
      addDays(TODAY, 0) < t.dueDate.toISOString().slice(0, 10)
        ? TODAY
        : t.dueDate.toISOString().slice(0, 10),
    );
    const at = new Date(due.getTime() - Math.floor(rand() * 3) * 86_400_000 + 5 * 3600_000);
    const picked = [...new Set(Array.from({ length: n }, () => pick(pool)))];
    await db.checklistFailure.createMany({
      data: picked.map((c) => ({
        taskId: t.id,
        checklistItemId: c.id,
        sopItemId: c.sopItemId,
        sopKind: c.sopKind,
        text: c.textSnapshot,
        note: pick(notes),
        reviewerType: "USER" as const,
        reviewerId: users.pmexec!.id,
        createdAt: at,
      })),
    });
  }
  // The Post SOP gets a v2 so open tasks show "SOP updated — Pull latest".
  const postSop = await db.sop.findFirst({
    where: { kind: "STANDARD", title: "Post SOP" },
    include: { items: true },
  });
  if (postSop) {
    await db.sopItem.create({
      data: {
        sopId: postSop.id,
        text: "Alt text written for accessibility",
        order: postSop.items.length,
        isRequired: false,
      },
    });
    const v2 = await db.sop.update({
      where: { id: postSop.id },
      data: { version: 2 },
      include: { items: true },
    });
    await db.sopVersion.create({
      data: {
        sopId: v2.id,
        version: 2,
        snapshot: { ...v2, changeNote: "Accessibility pass agreed in the team meeting" } as never,
        changedById: users.pmexec!.id,
      },
    });
    await db.task.updateMany({
      where: {
        status: { in: ["IN_PROGRESS", "REVISION", "IN_REVIEW", "ON_HOLD"] },
        checklist: { some: { sopItem: { sopId: postSop.id } } },
      },
      data: { sopOutdated: true },
    });
  }

  const byStatus = await db.task.groupBy({ by: ["status"], _count: { _all: true } });
  console.log(
    `✔ ${USERS.length} users · ${CLIENTS.length} clients · ${sops.length} SOPs · ${taskCount} tasks (${adhocCount} ad-hoc, ${spilledCount} spilled) in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  console.log("  by status:", Object.fromEntries(byStatus.map((g) => [g.status, g._count._all])));
  console.log(
    `  Login: admin@${DOMAIN} / ${PASSWORD} (also riya@, karan@, pranjal@, bhavik@, ayush@, sarvesh@, bhargavi@)`,
  );

  async function seedChecklist(
    taskId: string,
    clientId: string,
    typeCode: string,
    platform: Platform | null,
    status: TaskStatus,
    assigneeId: string,
  ) {
    if (status === "TODO") return; // checklist is built when work starts
    const matching = sops.filter(
      (sp) =>
        (sp.kind === "STANDARD" || sp.clientId === clientId) &&
        (sp.types.length === 0 || sp.types.includes(typeCode)) &&
        (sp.platforms.length === 0 || (platform !== null && sp.platforms.includes(platform))),
    );
    const submitted = atLeast(status, "IN_REVIEW") || status === "REVISION" || status === "ON_HOLD";
    const rows = matching.flatMap((sp) =>
      sp.items.map((it) => {
        const isReview = it.phase === "REVIEW";
        const ticked = isReview ? atLeast(status, "APPROVED") : submitted ? true : chance(0.5);
        const failed = status === "REVISION" && isReview && chance(0.5);
        return {
          taskId,
          sopItemId: it.id,
          sopKind: sp.kind,
          textSnapshot: it.text,
          sopVersion: 1,
          isRequired: it.isRequired,
          phase: it.phase,
          order: (sp.kind === "CLIENT" ? 100 : 0) + it.order,
          checkedById: ticked && it.isRequired ? (isReview ? users.pmexec!.id : assigneeId) : null,
          checkedAt: ticked && it.isRequired ? new Date() : null,
          failedInReview: failed,
          failCount: failed ? 1 : 0,
        };
      }),
    );
    if (rows.length) await db.taskChecklistItem.createMany({ data: rows });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
