import { ArchiveIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";

// PROTOTYPE LEO-37: multi-value filters with counts. Throwaway, on
// prototype/LEO-37 only; the implementation rewrites it test-first.

// What `FilterBar` shows: each group's values, which are picked, and how many
// records each would match.

export interface FilterOption {
  value: string;
  label: string;
  /** The heading it sits under in its group's menu. */
  section?: string;
  /** How many records it matches, given the other groups' picks. */
  count?: number;
}

export interface FilterGroup {
  id: string;
  label: string;
  icon?: LucideIcon;
  options: FilterOption[];
  values: string[];
  /** Holds one value at most: a pick replaces the last one and closes the list. */
  single?: boolean;
  /** Always holds a value, so it has no way to be removed. */
  required?: boolean;
}

export const folded = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLocaleLowerCase("es");

export function matchingOptions(options: FilterOption[], query: string): FilterOption[] {
  const needle = folded(query.trim());
  return options.filter((option) => folded(option.label).includes(needle));
}

export function optionSections(options: FilterOption[]) {
  const sections = new Map<string | undefined, FilterOption[]>();
  for (const option of options) {
    sections.set(option.section, [...(sections.get(option.section) ?? []), option]);
  }
  return [...sections].map(([name, listed]) => ({ name, options: listed }));
}

/** The picked values that are among `allowed`, in its order. */
export const pickedOf = <T extends string>(allowed: readonly T[], values: string[]): T[] =>
  allowed.filter((one) => values.includes(one));

export const recordStates = ["activos", "archivados"] as const;

export type RecordState = (typeof recordStates)[number];

export const defaultRecordStates: RecordState[] = ["activos"];

/**
 * The `Estado` filter of a list that keeps archived records: active and
 * archived, each with its count. `labels` agree with the records' gender.
 */
export function recordStateFilter(
  states: RecordState[],
  counts: { active: number; archived: number },
  labels: { active: string; archived: string },
): FilterGroup {
  return {
    id: "estado",
    label: "Estado",
    icon: ArchiveIcon,
    values: states,
    options: [
      { value: "activos", label: labels.active, count: counts.active },
      { value: "archivados", label: labels.archived, count: counts.archived },
    ],
  };
}

/** Whether a record in `active` shows under the picked states; none picked shows every one. */
export const showsRecord = (states: RecordState[], active: boolean) =>
  states.length === 0 || states.includes(active ? "activos" : "archivados");
