import { fieldProblems } from "#/components/form-problems.ts";
import { entryFieldNames, readRangeEntry } from "#/components/range-entry-values.ts";
import type { EntryValues } from "#/components/range-entry-values.ts";
import { requiredText } from "#/lib/form-text.ts";
import { rangeEntrySchema } from "#/lib/time-ranges.ts";

/** The fields each kind of closure asks for, in their order. */
export const closureFields = {
  days: ["firstDate", "lastDate"],
  hours: ["startDate", "startTime", "endDate", "endTime"],
} as const;

/** What is wrong with each field of a closure, by its name: every empty one, then what the schema refuses. */
export function closureProblems(values: EntryValues): Map<string, string> {
  const empty = closureFields[values.kind].filter((name) => values[name] === "");
  const { error } = rangeEntrySchema.safeParse(readRangeEntry(values), { reportInput: true });
  const issues = error?.issues ?? [];
  // Which end comes first is only known once both are dates.
  const wrong = issues.filter(({ code }) => code !== "custom");
  const names = entryFieldNames(values);
  const refused = fieldProblems(
    wrong.length > 0 ? wrong : issues,
    (issue) => {
      if (issue.message === "lastBeforeFirst") {
        return "Es anterior al primer día.";
      }
      if (issue.message === "endBeforeStart") {
        return "Tiene que ser después del inicio.";
      }
      const key = String(issue.path.at(-1));
      return (key === "start" || key === "end") && names[key].endsWith("Time")
        ? "Revisá la hora."
        : "Revisá la fecha.";
    },
    names,
  );
  return new Map([
    ...refused.map(({ field, message }) => [field, message] as const),
    ...empty.map((name) => [name, requiredText] as const),
  ]);
}
