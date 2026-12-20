import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "./auth.config";
import { verifyCredentials } from "@/server/domain/user/credentials";
import { LoginSchema } from "@/lib/schemas/auth";

class InvalidLogin extends CredentialsSignin {
  override code = "invalid_credentials";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: { label: "Email" }, password: { label: "Password", type: "password" } },
      async authorize(raw) {
        const parsed = LoginSchema.safeParse(raw);
        if (!parsed.success) throw new InvalidLogin();
        const user = await verifyCredentials(parsed.data.email, parsed.data.password);
        if (!user) throw new InvalidLogin();
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
    // Google sign-in can be added here later (PLAN §1: optional).
  ],
});
