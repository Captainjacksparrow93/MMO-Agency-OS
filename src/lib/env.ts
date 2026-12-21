import { z } from "zod";

/**
 * All configuration comes from env vars (documented in .env.example).
 * Parsed lazily so build steps that don't need the DB don't fail.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().optional(),
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 chars"),
  APP_TIMEZONE: z.string().default("Asia/Kolkata"),
  STORAGE_DRIVER: z.enum(["local", "vercel-blob"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./.uploads"),
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  EMAIL_DRIVER: z.enum(["console", "webhook"]).default("console"),
  EMAIL_WEBHOOK_URL: z.string().url().optional(),
  /** Public base URL used in links sent outside the app (WhatsApp/email via n8n). */
  APP_URL: z.string().url().optional(),
  /** Local testing only: allow http:// and private/loopback webhook URLs in production mode. */
  WEBHOOK_ALLOW_PRIVATE: z.enum(["0", "1"]).optional(),
  CRON_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
      throw new Error(`Invalid environment configuration:\n${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}
