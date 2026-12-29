import { UserIcon } from "lucide-react";

/** A contact's initials, or a figure for one with no name. Their name is always beside it. */
export function ContactAvatar({ name }: { name: string | null }) {
  const initials = (name ?? "")
    .split(/\s+/)
    .filter((word) => /^\p{L}/u.test(word))
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase());
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted text-xs text-muted-foreground select-none"
    >
      {initials.length > 0 ? initials.join("") : <UserIcon className="size-4" />}
    </span>
  );
}
