import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, describe, expect, test } from "vite-plus/test";

import { checkVerificationPaths } from "./check-verification-paths.ts";

const root = mkdtempSync(path.join(tmpdir(), "verification-paths-"));

for (const filePath of [
  "src/routes/_app/agenda/index.tsx",
  "src/routes/ingresar.tsx",
  "src/organization/offices.ts",
  "src/organization/offices-archive.ts",
  "src/styles.css",
]) {
  mkdirSync(path.join(root, path.dirname(filePath)), { recursive: true });
  writeFileSync(path.join(root, filePath), "");
}

afterAll(() => {
  rmSync(root, { force: true, recursive: true });
});

function missingIn(contents: string): string[] {
  return checkVerificationPaths({ contents, rootDirectory: root }).map(
    (reference) => `${reference.lineNumber} ${reference.path}`,
  );
}

describe("verification paths", () => {
  test("accepts a file from the repo root and a route from src/routes/", () => {
    expect(missingIn("Paths: `src/styles.css`, `ingresar.tsx`, `_app/agenda/index.tsx`.")).toEqual(
      [],
    );
  });

  test("accepts a directory and a pattern that matches a file", () => {
    expect(missingIn("Paths: `_app/agenda/`, `src/organization/offices*.ts`.")).toEqual([]);
  });

  test("reports a file that is gone, with its line", () => {
    expect(missingIn("### Offices\n\nPaths: `src/styles.css`, `src/lib/offices.ts`.")).toEqual([
      "3 src/lib/offices.ts",
    ]);
  });

  test("reports a pattern that matches nothing and a file named as a directory", () => {
    expect(missingIn("Paths: `src/organization/rooms*.ts`, `ingresar.tsx/`.")).toEqual([
      "1 src/organization/rooms*.ts",
      "1 ingresar.tsx/",
    ]);
  });

  test("does not let a pattern's star cross a directory", () => {
    expect(missingIn("Paths: `src/*.ts`.")).toEqual(["1 src/*.ts"]);
  });

  test("reports a directory named without its slash, bare or by a pattern", () => {
    expect(missingIn("Paths: `src/organization`, `src/organiz*`.")).toEqual([
      "1 src/organization",
      "1 src/organiz*",
    ]);
  });

  test("matches each star of a pattern in order, without reusing a character", () => {
    expect(missingIn("Paths: `src/organization/o*-*.ts`, `src/organization/*s*.ts`.")).toEqual([]);
    expect(
      missingIn("Paths: `src/organization/offices*s.ts`, `src/organization/a*-*.ts`."),
    ).toEqual(["1 src/organization/offices*s.ts", "1 src/organization/a*-*.ts"]);
  });

  test("reads a star as the only wildcard", () => {
    expect(missingIn("Paths: `src/**/offices.ts`, `src/styles.cs?`.")).toEqual([
      "1 src/**/offices.ts",
      "1 src/styles.cs?",
    ]);
  });

  test("reads only the Paths lines", () => {
    expect(missingIn("Open `src/lib/gone.ts` first.\n\n    Paths: `src/lib/gone.ts`.")).toEqual([]);
  });
});
