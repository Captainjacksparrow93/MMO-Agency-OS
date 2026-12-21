import { cn } from "@/lib/utils";

/** Client logo, or a monogram of the client code. */
export function ClientLogo({
  client,
  size = "md",
  className,
}: {
  client: { code: string; name: string; logoUrl?: string | null };
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const s = { sm: "size-7 text-[10px]", md: "size-9 text-[11px]", lg: "size-14 text-sm" }[size];
  return (
    <span
      className={cn(
        "border-border bg-surface-strong text-accent inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border font-mono font-semibold",
        s,
        className,
      )}
      title={client.name}
    >
      {client.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={client.logoUrl} alt="" className="size-full object-cover" />
      ) : (
        client.code
      )}
    </span>
  );
}
