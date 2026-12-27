import { describe, expect, test } from "vite-plus/test";

import {
  findOversizedDocs,
  findOversizedFiles,
  maxDocBytes,
  maxEstimatedTokens,
} from "./check-file-tokens.ts";

const overCeiling = maxEstimatedTokens * 4 + 1;

describe("file-token ceiling", () => {
  test("reports a source file over the ceiling, with its estimate", () => {
    expect(
      findOversizedFiles([{ byteLength: overCeiling, filePath: "src/server/members.ts" }]),
    ).toEqual([{ estimatedTokens: maxEstimatedTokens + 1, filePath: "src/server/members.ts" }]);
  });

  test("passes a file exactly at the ceiling", () => {
    expect(
      findOversizedFiles([{ byteLength: maxEstimatedTokens * 4, filePath: "src/lib/a.ts" }]),
    ).toEqual([]);
  });

  test("exempts tests, generated files and anything outside src", () => {
    expect(
      findOversizedFiles(
        [
          "src/server/members.test.ts",
          "src/organization/members.workers.test.ts",
          "src/routeTree.gen.ts",
          "src/env.d.ts",
          "scripts/check-comment-language.ts",
          "src/organization/migrations/meta/0000_snapshot.json",
        ].map((filePath) => ({ byteLength: overCeiling, filePath })),
      ),
    ).toEqual([]);
  });

  test("lists the largest first", () => {
    expect(
      findOversizedFiles([
        { byteLength: overCeiling, filePath: "src/a.tsx" },
        { byteLength: overCeiling * 2, filePath: "src/b.tsx" },
      ]).map((violation) => violation.filePath),
    ).toEqual(["src/b.tsx", "src/a.tsx"]);
  });

  test("leaves out the paths the project exempts, and nothing named like one", () => {
    const files = ["src/components/ui/a.tsx", "src/components/ui-kit.tsx"].map((filePath) => ({
      byteLength: overCeiling,
      filePath,
    }));
    expect(
      findOversizedFiles(files, ["src/components/ui"]).map(({ filePath }) => filePath),
    ).toEqual(["src/components/ui-kit.tsx"]);
  });
});

describe("agent-doc size ceiling", () => {
  test("reports validation.md as it was when it outgrew a read, at 32,660 bytes", () => {
    expect(
      findOversizedDocs([{ byteLength: 32_660, filePath: "docs/agents/validation.md" }]).oversized,
    ).toEqual([
      { allowedBytes: maxDocBytes, byteLength: 32_660, filePath: "docs/agents/validation.md" },
    ]);
  });

  test("checks AGENTS.md and GLOSSARY.md, and passes a doc exactly at the ceiling", () => {
    expect(
      findOversizedDocs([
        { byteLength: maxDocBytes + 1, filePath: "AGENTS.md" },
        { byteLength: maxDocBytes + 1, filePath: "GLOSSARY.md" },
        { byteLength: maxDocBytes, filePath: "docs/agents/review.md" },
      ]).oversized.map((violation) => violation.filePath),
    ).toEqual(["AGENTS.md", "GLOSSARY.md"]);
  });

  test("leaves docs outside the agent docs alone", () => {
    expect(
      findOversizedDocs([
        { byteLength: maxDocBytes * 2, filePath: "docs/domain/assistant.md" },
        { byteLength: maxDocBytes * 2, filePath: "docs/agents/notes/long.md" },
      ]).oversized,
    ).toEqual([]);
  });

  const fixtureAllowance = { "docs/agents/a.md": 30_000, "docs/agents/b.md": 40_000 };

  test("holds an allowed doc at its allowance", () => {
    expect(
      findOversizedDocs(
        [
          { byteLength: 30_001, filePath: "docs/agents/a.md" },
          { byteLength: 40_000, filePath: "docs/agents/b.md" },
        ],
        fixtureAllowance,
      ).oversized.map((violation) => violation.filePath),
    ).toEqual(["docs/agents/a.md"]);
  });

  test("reports an allowance whose doc is now under the ceiling, or gone", () => {
    expect(
      findOversizedDocs(
        [{ byteLength: maxDocBytes, filePath: "docs/agents/a.md" }],
        fixtureAllowance,
      ).staleAllowances,
    ).toEqual(["docs/agents/a.md", "docs/agents/b.md"]);
  });
});
