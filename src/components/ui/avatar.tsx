import { cn, initials } from "@/lib/utils";

export type AvatarUser = { name: string; colour: string; avatarUrl?: string | null };

const SIZES = {
  xs: "size-5 text-[9px]",
  sm: "size-7 text-[11px]",
  md: "size-9 text-xs",
  lg: "size-12 text-sm",
};

/** Avatar with the person's personal colour ring (assignee highlight everywhere). */
export function Avatar({
  user,
  size = "sm",
  className,
}: {
  user: AvatarUser;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      title={user.name}
      className={cn(
        "ring-offset-bg relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white ring-2 ring-offset-2",
        SIZES[size],
        className,
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${user.colour} 70%, #0a0f1c)`,
        ["--tw-ring-color" as string]: user.colour,
      }}
    >
      {user.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden>{initials(user.name)}</span>
      )}
      <span className="sr-only">{user.name}</span>
    </span>
  );
}

/** Avatar + name in the person's colour. */
export function AssigneeTag({ user, className }: { user: AvatarUser; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", className)}>
      <Avatar user={user} size="xs" />
      <span style={{ color: user.colour }}>{user.name}</span>
    </span>
  );
}
