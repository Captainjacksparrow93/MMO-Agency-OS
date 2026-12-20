# Monk OS — production image (for the VPS move; Vercel doesn't use this).
#   docker build -t monk-os .
#   docker compose up        (app + postgres, see docker-compose.yml)

FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 BUILD_STANDALONE=1
# Build needs no live DB; a placeholder URL keeps env parsing happy.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build AUTH_SECRET=build-time-placeholder-secret pnpm build

FROM base AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 APP_TIMEZONE=Asia/Kolkata
RUN addgroup -S monk && adduser -S monk -G monk
# Standalone server + static assets
COPY --from=build --chown=monk:monk /app/.next/standalone ./
COPY --from=build --chown=monk:monk /app/.next/static ./.next/static
COPY --from=build --chown=monk:monk /app/public ./public
# Prisma CLI + migrations so the container can run `migrate deploy` on start
COPY --from=build --chown=monk:monk /app/prisma ./prisma
COPY --from=build --chown=monk:monk /app/prisma.config.ts ./prisma.config.ts
COPY --from=build --chown=monk:monk /app/node_modules ./node_modules
COPY --from=build --chown=monk:monk /app/src/generated ./src/generated
RUN mkdir -p /app/.uploads && chown monk:monk /app/.uploads
USER monk
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && node server.js"]
