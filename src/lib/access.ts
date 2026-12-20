/** The roles a member holds, in any combination (GLOSSARY.md). */
export const roleNames = ["admin", "receptionist", "practitioner"] as const;

export type Role = (typeof roleNames)[number];

export function parseRoles(value: string): Role[] {
  const names = value.split(",").map((name) => name.trim());
  return roleNames.filter((role) => names.includes(role));
}

/**
 * Whether the roles act for every practitioner, not only themselves: an admin
 * or reception books for, and sees the appointments and free times of, anyone.
 */
export function actsForEveryone(actor: { roles: readonly Role[] }): boolean {
  return actor.roles.includes("admin") || actor.roles.includes("receptionist");
}

/**
 * Whether the actor sees a patient in full (ADR-0022): an admin sees every
 * patient; a practitioner, one whose `editorIds` (the members on the patient's
 * editors list) name them. The actor is an active member, as every caller the
 * object authorizes is, so an editor who is deactivated or loses the role
 * stops counting.
 */
export function seesPatientInFull(
  actor: { userId: string; roles: readonly Role[] },
  editorIds: readonly string[],
): boolean {
  return (
    actor.roles.includes("admin") ||
    (actor.roles.includes("practitioner") && editorIds.includes(actor.userId))
  );
}
