/**
 * @mentions in comments. PURE module. A mention is "@" followed by a person's
 * first name (or full name with spaces removed / dots), case-insensitive,
 * e.g. "@pranjal", "@Riya", "@riya.shah".
 */
export type MentionUser = { id: string; name: string };

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function mentionHandle(name: string): string {
  return key(name.split(/\s+/)[0] ?? name);
}

export function extractMentions(body: string, users: MentionUser[]): string[] {
  const ids = new Set<string>();
  for (const m of body.matchAll(/(^|[^\w@])@([A-Za-z][\w.]*)/g)) {
    const handle = key(m[2]!);
    const u =
      users.find((u) => key(u.name) === handle) ??
      users.find((u) => mentionHandle(u.name) === handle);
    if (u) ids.add(u.id);
  }
  return [...ids];
}
