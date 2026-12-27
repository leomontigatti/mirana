import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";

import { isUnder, readCheckSettings } from "./check-settings.ts";

let root = "";
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "check-settings-"));
  mkdirSync(path.join(root, "scripts"));
});
afterEach(() => rmSync(root, { force: true, recursive: true }));

const read = (settings: unknown) => {
  writeFileSync(path.join(root, "scripts/checks.json"), JSON.stringify(settings));
  return readCheckSettings(root);
};

describe("a project's check settings", () => {
  test("exempt nothing a project does not name", () => {
    expect(read({ migrations: [] })).toEqual({
      migrations: [],
      commentLanguage: { exemptDocs: {}, notSpanish: {} },
      typeAssertions: { exemptDirectories: {} },
      fileTokens: { exemptSources: {}, docAllowances: {} },
    });
  });

  test("refuse an exemption with no reason", () => {
    const exemptDocs = { "docs/research": " " };
    expect(() => read({ migrations: [], commentLanguage: { exemptDocs } })).toThrow(
      "docs/research",
    );
  });

  test("refuse a key no check reads, so a misspelled exemption is noticed", () => {
    expect(() => read({ migrations: [], fileToken: {} })).toThrow("fileToken");
  });

  test("a path covers itself and what is inside it, and nothing that only starts like it", () => {
    const covered = ["docs/adr", "docs/adr/0001.md", "docs/adr-old/1.md"].filter((file) =>
      isUnder(file, ["docs/adr"]),
    );
    expect(covered).toEqual(["docs/adr", "docs/adr/0001.md"]);
  });
});
