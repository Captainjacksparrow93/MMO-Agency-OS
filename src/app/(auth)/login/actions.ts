"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/server/auth";
import { LoginSchema } from "@/lib/schemas/auth";

export type LoginState = {
  error?: string;
  fieldErrors?: Partial<Record<"email" | "password", string>>;
  email?: string;
};

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };
  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) {
    const fe: LoginState["fieldErrors"] = {};
    for (const i of parsed.error.issues) fe[i.path[0] as "email" | "password"] = i.message;
    return { fieldErrors: fe, email: raw.email };
  }
  const callbackUrl = String(formData.get("callbackUrl") || "/");
  try {
    await signIn("credentials", {
      ...parsed.data,
      redirectTo: callbackUrl.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/",
    });
    return {};
  } catch (err) {
    if (err instanceof AuthError) return { error: "Wrong email or password.", email: raw.email };
    throw err; // NEXT_REDIRECT on success
  }
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}
