import { readFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

// What the shared checks need to know about this project, from its own
// `scripts/checks.json`: where its migrations are, and what each check leaves out here.
// An exemption is a name and its reason, so none stands without one, and a key no check
// reads is an error rather than a setting that does nothing.

const reasons = z.record(z.string(), z.string().trim().min(1)).default({});

const settingsSchema = z.strictObject({
  /** Each set of migrations: where drizzle writes it, and the command that adds one. */
  migrations: z.array(z.strictObject({ directory: z.string(), generate: z.string() })),
  commentLanguage: z
    .strictObject({
      /** Markdown files and directories that record something external, so stay as written. */
      exemptDocs: reasons,
      /** Glossary words that are no evidence of Spanish: spelled as in English, or a name. */
      notSpanish: reasons,
    })
    .prefault({}),
  typeAssertions: z
    .strictObject({
      /** Directories copied from elsewhere, whose assertions are not this project's to remove. */
      exemptDirectories: reasons,
    })
    .prefault({}),
  fileTokens: z
    .strictObject({
      /** Paths under `src/` whose size is not this project's to keep down. */
      exemptSources: reasons,
      /** Agent docs over the ceiling, each held at the size it has until a split. */
      docAllowances: z.record(z.string(), z.number().int().positive()).default({}),
    })
    .prefault({}),
});

export type CheckSettings = z.infer<typeof settingsSchema>;

export const settingsPath = "scripts/checks.json";

export function readCheckSettings(rootDirectory = process.cwd()): CheckSettings {
  return settingsSchema.parse(
    JSON.parse(readFileSync(path.join(rootDirectory, settingsPath), "utf8")),
  );
}

/** Whether `filePath` is one of `paths`, or inside one. */
export const isUnder = (filePath: string, paths: string[]) =>
  paths.some((entry) => filePath === entry || filePath.startsWith(`${entry}/`));
