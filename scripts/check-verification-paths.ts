import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

// Every path the feature map names is still there.
//
// Each section of the feature map (`docs/agents/feature-map-*.md`, which
// `docs/agents/verification.md` § Feature map points to) opens with a `Paths:` line, the files whose change calls for that section's flow. A file
// that is moved or renamed leaves its old name behind, and the section then
// goes unread for the very change it was written for. This check moves that
// failure to the commit that moves the file.
//
// A path is read from the repo root, and a route may be named from
// `src/routes/`. A path ending in `/` is a directory, and a `*` stands for
// part of one file name.

const docsDirectory = "docs/agents";
const featureMapDocPattern = /^feature-map-.+\.md$/;
const routesDirectory = "src/routes";

type PathReference = {
  lineNumber: number;
  path: string;
};

function isDirectory(directoryPath: string): boolean {
  return statSync(directoryPath, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

/** Whether a file name is the pattern, each `*` standing for any run of characters. */
function matchesPattern(fileName: string, pattern: string): boolean {
  const [start = "", ...rest] = pattern.split("*");
  const end = rest.pop();

  if (end === undefined) {
    return fileName === start;
  }

  let matched = fileName.startsWith(start) ? start.length : -1;

  for (const part of rest) {
    const found = matched === -1 ? -1 : fileName.indexOf(part, matched);
    matched = found === -1 ? -1 : found + part.length;
  }

  return matched !== -1 && fileName.length - end.length >= matched && fileName.endsWith(end);
}

function exists(rootDirectory: string, reference: string): boolean {
  return ["", routesDirectory].some((base) => {
    const referencePath = path.join(rootDirectory, base, reference);

    if (reference.endsWith("/")) {
      return isDirectory(referencePath);
    }

    const directoryPath = path.dirname(referencePath);
    const pattern = path.basename(referencePath);

    return (
      isDirectory(directoryPath) &&
      readdirSync(directoryPath, { withFileTypes: true }).some(
        (entry) => entry.isFile() && matchesPattern(entry.name, pattern),
      )
    );
  });
}

export function checkVerificationPaths(options: {
  contents: string;
  rootDirectory?: string;
}): PathReference[] {
  const rootDirectory = options.rootDirectory ?? process.cwd();

  return options.contents
    .split("\n")
    .flatMap((line, index) =>
      line.startsWith("Paths:")
        ? [...line.matchAll(/`([^`]+)`/g)]
            .map((match) => match[1] ?? "")
            .flatMap((reference) =>
              exists(rootDirectory, reference) ? [] : [{ lineNumber: index + 1, path: reference }],
            )
        : [],
    );
}

function runVerificationPathsCheck(): void {
  const featureMapDocs = readdirSync(docsDirectory).filter((fileName) =>
    featureMapDocPattern.test(fileName),
  );

  if (featureMapDocs.length === 0) {
    throw new Error(`No feature map doc (feature-map-*.md) in ${docsDirectory}.`);
  }

  const missing = featureMapDocs.flatMap((fileName) => {
    const docPath = path.join(docsDirectory, fileName);
    return checkVerificationPaths({ contents: readFileSync(docPath, "utf8") }).map(
      (reference) => `- ${docPath}:${reference.lineNumber} ${reference.path}`,
    );
  });

  if (missing.length === 0) {
    return;
  }

  throw new Error(
    [
      "Paths in the feature map that match no file:",
      ...missing,
      "",
      "Name the file where it is now, or drop the path when the file is gone.",
    ].join("\n"),
  );
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  try {
    runVerificationPathsCheck();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = 1;
  }
}
