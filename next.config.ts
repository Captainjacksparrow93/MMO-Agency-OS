import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output keeps the Docker/VPS image small (set in the Dockerfile).
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  // Cache Components is off on purpose: almost every Monk OS page is
  // per-user and dynamic, so the classic request-time model is simpler.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
