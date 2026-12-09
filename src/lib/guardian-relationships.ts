/** How a guardian (ui: "Responsable") is related to the patient, in the order the form offers them. */
export const guardianRelationships = ["parent", "tutor", "other"] as const;

export type GuardianRelationship = (typeof guardianRelationships)[number];

export const guardianRelationshipLabels: Record<GuardianRelationship, string> = {
  parent: "Padre/madre",
  tutor: "Tutor",
  other: "Otro",
};

/** A stored relationship as the UI writes it; text that is no code shows as it is. */
export function guardianRelationshipLabel(text: string): string {
  const relationship = guardianRelationships.find((code) => code === text);
  return relationship ? guardianRelationshipLabels[relationship] : text;
}
