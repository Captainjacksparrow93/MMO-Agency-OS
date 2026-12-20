import { defineConfig } from "prisma/config";

// Load .env without extra dependencies (Node >= 21.7). Ignored if absent,
// e.g. on Vercel or in Docker where env vars are injected.
try {
  process.loadEnvFile();
} catch {
  /* no .env file */
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.ts",
  },
  datasource: {
    // Migrations need a direct (non-pooled) connection. The app itself uses
    // the pooled DATABASE_URL through the pg driver adapter (src/server/db.ts).
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
