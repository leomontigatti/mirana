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
 * Whether the actor edits the patient (ADR-0022): an admin, or an active
 * member with the practitioner role whom `editorIds` (the members on the
 * patient's editors list) name. The actor is an active member, as every caller
 * the object authorizes is, so an editor who is deactivated or loses the role
 * stops counting. Who adds to a patient's editors list.
 */
export function editsPatient(
  actor: { userId: string; roles: readonly Role[] },
  editorIds: readonly string[],
): boolean {
  return (
    actor.roles.includes("admin") ||
    (actor.roles.includes("practitioner") && editorIds.includes(actor.userId))
  );
}

/**
 * Whether the actor sees and changes a patient's details in full, their
 * contact, coverages, guardians and consent included: whoever edits them
 * (`editsPatient`), and a receptionist, for every patient
 * (docs/domain/access.md). It covers patient details, never clinical content,
 * which no receptionist reads.
 */
export function seesPatientInFull(
  actor: { userId: string; roles: readonly Role[] },
  editorIds: readonly string[],
): boolean {
  return actor.roles.includes("receptionist") || editsPatient(actor, editorIds);
}
