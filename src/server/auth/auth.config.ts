import type { NextAuthConfig } from "next-auth";

/**
 * DB-free part of the Auth.js config, shared by the proxy (route gating) and
 * the full config in ./index.ts. Sessions are JWT cookies; the user record is
 * re-loaded from the DB on every server request (see session.ts), so role
 * changes and deactivation apply immediately.
 */
// /api/v1 authenticates with API keys (agents/tools), not the session cookie.
export const PUBLIC_PATHS = [
  "/login",
  "/share",
  "/api/auth",
  "/api/health",
  "/api/cron",
  "/api/v1",
];

export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 14 },
  trustHost: true,
  providers: [], // added in ./index.ts
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;
      return !!auth?.user;
    },
    jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.uid && session.user) session.user.id = token.uid as string;
      return session;
    },
  },
} satisfies NextAuthConfig;
