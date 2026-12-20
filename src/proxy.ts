import NextAuth from "next-auth";
import { authConfig } from "@/server/auth/auth.config";

// Gate every page behind login (except PUBLIC_PATHS in auth.config.ts). Real
// permission checks happen on the server in domain functions; this is just the
// front door.
const { auth } = NextAuth(authConfig);

export default auth;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
