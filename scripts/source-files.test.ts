import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";

import { collectSourceFiles, readSourceFile } from "./source-files.ts";

let root = "";

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "source-files-"));
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

function write(relativePath: string, contents = "") {
  const absolutePath = path.join(root, relativePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, contents);
}

function collected() {
  return collectSourceFiles({
    directoryPath: root,
    keeps: (fileName) => fileName.endsWith(".md"),
  })
    .map((absolutePath) => path.relative(root, absolutePath))
    .sort();
}

describe("collectSourceFiles", () => {
  test("walks nested directories and keeps only what it is asked for", () => {
    write("a.md");
    write("nested/b.md");
    write("nested/c.txt");

    expect(collected()).toEqual(["a.md", path.join("nested", "b.md")]);
  });

  test("does not descend into `node_modules`", () => {
    write("a.md");
    write("node_modules/pkg/readme.md");

    expect(collected()).toEqual(["a.md"]);
  });

  // The shape that broke the comment-language gate in the main checkout: this
  // repo keeps its worktrees at `.claude/worktrees/<name>`, inside a directory
  // the doc scan walks, so the guardrail read a whole second copy of the repo
  // and reported 262 findings against another branch's files.
  test("does not descend into a git worktree, whose `.git` is a file", () => {
    write("a.md");
    write(".claude/worktrees/other/.git", "gitdir: /elsewhere/.git/worktrees/other\n");
    write(".claude/worktrees/other/docs/spanish.md", "El turno no se libera.\n");

    expect(collected()).toEqual(["a.md"]);
  });

  test("does not descend into a clone, whose `.git` is a directory", () => {
    write("a.md");
    write("vendor/repo/.git/HEAD", "ref: refs/heads/master\n");
    write("vendor/repo/docs/spanish.md", "El turno no se libera.\n");

    expect(collected()).toEqual(["a.md"]);
  });

  // A lint test writes probe files into the tree and removes them straight
  // after, so a guardrail running beside it can list a directory that is gone
  // by the time it is walked.
  test("skips a directory removed while the walk is under way", () => {
    write("first/a.md");
    write("second/b.md");

    // Whichever directory is walked first, its file removes both, so the walk
    // then reaches a directory that no longer exists.
    const files = collectSourceFiles({
      directoryPath: root,
      keeps: () => {
        rmSync(path.join(root, "first"), { force: true, recursive: true });
        rmSync(path.join(root, "second"), { force: true, recursive: true });
        return true;
      },
    });

    expect(files).toHaveLength(1);
  });
});

describe("readSourceFile", () => {
  test("reads a file that is there", () => {
    write("a.md", "hello\n");

    expect(readSourceFile(path.join(root, "a.md"))).toBe("hello\n");
  });

  test("reads a missing file as absent", () => {
    expect(readSourceFile(path.join(root, "gone.md"))).toBeUndefined();
  });
});
