import { redirect } from "next/navigation";
import { LogoMark } from "@/components/brand/logo";
import { Card } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/");
  const sp = await searchParams;
  const callbackUrl = toSafePath(sp.callbackUrl);
  return (
    <main className="bg-grid relative flex min-h-dvh items-center justify-center overflow-hidden px-4">
      <div
        aria-hidden
        className="bg-accent-gradient pointer-events-none absolute top-1/4 left-1/2 size-[520px] -translate-x-1/2 rounded-full opacity-[0.12] blur-3xl"
      />
      <Card className="relative w-full max-w-sm p-7">
        <div className="mb-6 flex flex-col items-center text-center">
          <LogoMark className="size-11" />
          <h1 className="mt-4 text-xl font-semibold tracking-tight">
            Monk <span className="text-accent-gradient">OS</span>
          </h1>
          <p className="text-fg-muted mt-1 text-sm">
            Sign in to Monk Media One&apos;s command center.
          </p>
        </div>
        <LoginForm callbackUrl={callbackUrl} />
      </Card>
    </main>
  );
}

/** Only allow redirects back into this app: keep path + query, drop any host. */
function toSafePath(raw: string | string[] | undefined): string {
  if (typeof raw !== "string" || !raw) return "/";
  try {
    const u = new URL(raw, "http://local");
    const path = u.pathname + u.search;
    return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/login")
      ? path
      : "/";
  } catch {
    return "/";
  }
}
