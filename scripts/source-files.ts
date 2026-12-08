import { type Dirent, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// One directory walk for the guardrails that scan the tree: each says which
// files it keeps, and none grows its own copy of the walk.

type CollectSourceFilesOptions = {
  directoryPath: string;
  /** Keep this file. Receives the file name, not the path. */
  keeps: (fileName: string) => boolean;
};

/**
 * A nested checkout: a git worktree carries a `.git` file pointing at the real
 * gitdir, a clone carries a `.git` directory. Either way the tree below it
 * belongs to another checkout and is not this repo's source.
 *
 * A worktree or clone nested inside the repo (a tool's scratch checkout, say)
 * would otherwise be read as a second copy of the source, at whatever commit it
 * sits on, and fail the check over work that is not this branch's. CI never sees
 * it, since a fresh clone has none.
 */
function isNestedCheckout(directoryPath: string): boolean {
  return existsSync(path.join(directoryPath, ".git"));
}

// The lint tests write probe files into the tree and remove them straight after,
// so a guardrail running beside them can list a path that is gone by the time it
// is walked or read. A path that is gone is not part of the tree.
function isGone(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** The file's text, or `undefined` when it is gone. */
export function readSourceFile(filePath: string): string | undefined {
  try {
    return readFileSync(filePath, "utf8");
  } catch (error) {
    if (isGone(error)) return undefined;
    throw error;
  }
}

function entriesOf(directoryPath: string, retried = false): Dirent[] {
  try {
    return readdirSync(directoryPath, { withFileTypes: true });
  } catch (error) {
    if (!isGone(error)) throw error;
    if (!existsSync(directoryPath)) return [];
    if (retried) throw error;
    // Where the file system gives no entry types, Node looks each entry up, and
    // one that went meanwhile fails the whole listing: list its siblings once more.
    return entriesOf(directoryPath, true);
  }
}

export function collectSourceFiles(options: CollectSourceFilesOptions): string[] {
  const entries = entriesOf(options.directoryPath);

  return entries.flatMap((entry) => {
    const entryPath = path.join(options.directoryPath, entry.name);

    if (entry.isDirectory()) {
      return entry.name === "node_modules" || isNestedCheckout(entryPath)
        ? []
        : collectSourceFiles({ ...options, directoryPath: entryPath });
    }

    return options.keeps(entry.name) ? [entryPath] : [];
  });
}
