import { describe, expect, test } from "vite-plus/test";

import { countTests, testEditProblems } from "./check-test-edits.ts";

const file = (path: string, source: string) => ({ path, source });

const twoCases = `describe("booking", () => {
  it("books a free time", () => {});
  describe("when taken", () => {
    it("refuses the time", () => {});
  });
});
`;

describe("test-protection gate", () => {
  test("passes an added test, an edited body and a new test file", () => {
    const path = "src/booking.test.ts";
    const edited = twoCases.replace("{});", "{ expect(1).toBe(1); });");
    expect(
      testEditProblems([
        { before: file(path, twoCases), after: file(path, `${edited}it("c", () => {});`) },
        { after: file("src/agenda.test.tsx", 'test("shows the week", () => {});') },
      ]),
    ).toEqual([]);
  });

  test("reports a deleted test file, unit, Workers or e2e, and not a deleted helper", () => {
    const problems = testEditProblems(
      [
        "src/organization/outbox.workers.test.ts",
        "scripts/check-labels.test.ts",
        "tests/e2e/smoke.spec.ts",
        "tests/e2e/auth.setup.ts",
        "src/organization/organization.test-support.ts",
        "src/booking.ts",
      ].map((path) => ({ before: file(path, twoCases) })),
    );
    expect(problems).toEqual([
      "src/organization/outbox.workers.test.ts: on origin/main, deleted here.",
      "scripts/check-labels.test.ts: on origin/main, deleted here.",
      "tests/e2e/smoke.spec.ts: on origin/main, deleted here.",
      "tests/e2e/auth.setup.ts: on origin/main, deleted here.",
    ]);
  });

  test("reports a file with fewer cases, counting the ones nested in describe", () => {
    const path = "src/booking.test.ts";
    const fewer = twoCases.replace(/\s*it\("refuses[^\n]*/, "");
    expect(testEditProblems([{ before: file(path, twoCases), after: file(path, fewer) }])).toEqual([
      "src/booking.test.ts: 2 test cases on origin/main, 1 here.",
    ]);
  });

  test("judges a renamed file against its old path", () => {
    const before = file("src/old.test.ts", twoCases);
    expect(testEditProblems([{ before, after: file("src/new.test.ts", twoCases) }])).toEqual([]);
    const setup = file("tests/e2e/auth.setup.ts", twoCases);
    expect(
      testEditProblems([{ before: setup, after: file("tests/e2e/login.setup.ts", twoCases) }]),
    ).toEqual([
      "tests/e2e/auth.setup.ts: moved to tests/e2e/login.setup.ts, which is not a test file, so its tests no longer run.",
    ]);
    expect(
      testEditProblems([{ before, after: file("src/new.test.ts", 'it("one", () => {});') }]),
    ).toEqual(["src/new.test.ts (was src/old.test.ts): 2 test cases on origin/main, 1 here."]);
    expect(
      testEditProblems([{ before, after: file("src/new.test-support.ts", twoCases) }]),
    ).toEqual([
      "src/old.test.ts: moved to src/new.test-support.ts, which is not a test file, so its tests no longer run.",
    ]);
  });

  test("reports each skip, only, todo, expected failure or run condition the branch adds", () => {
    const path = "tests/e2e/booking.spec.ts";
    const declarations: [string, string][] = [
      ["skip", 'it.skip("a", () => {});'],
      ["only", 'describe.only("a", () => {});'],
      ["todo", 'it.todo("a");'],
      ["fails", 'it.fails("a", () => {});'],
      ["skipIf", 'it.skipIf(process.env.CI)("a", () => {});'],
      ["runIf", 'describe.runIf(ready)("a", () => {});'],
      ["only", 'test.describe.serial.only("a", () => {});'],
      ["fixme", 'test.fixme("a", async () => {});'],
    ];
    for (const [weakener, declaration] of declarations) {
      const problems = testEditProblems([
        { before: file(path, twoCases), after: file(path, twoCases + declaration) },
        { after: file("src/new.test.ts", declaration) },
      ]);
      expect(problems).toEqual([
        `tests/e2e/booking.spec.ts: adds \`.${weakener}\` (0 on origin/main, 1 here).`,
        `src/new.test.ts: adds \`.${weakener}\` (0 on origin/main, 1 here).`,
      ]);
    }
  });

  test("passes a skip that was already on main", () => {
    const path = "src/booking.test.ts";
    const skipped = twoCases.replace('it("books', 'it.skip("books');
    expect(testEditProblems([{ before: file(path, skipped), after: file(path, skipped) }])).toEqual(
      [],
    );
  });
});

describe("counting test cases", () => {
  test("counts a parametrised declaration once, and hooks, steps and regex tests not at all", () => {
    const source = [
      'test.each([[1], [2]])("adds %i", (n) => {});',
      "it.concurrent.each`",
      "  a | b",
      "  ${1} | ${2}",
      '`("adds $a", () => {});',
      "test.beforeEach(() => {});",
      'test("steps", async () => { await test.step("one", () => {}); });',
      'test.describe("group", () => { test.use({}); });',
      "if (/^it\\(/.test(name)) found.test(name);",
    ].join("\n");
    expect(countTests(source).cases).toBe(3);
  });

  test("counts a declaration with type arguments, and one under a playwright alias", () => {
    const source = [
      'import { test as setup } from "@playwright/test";',
      'it.each<[number, string]>([[1, "a"]])("reads %s", () => {});',
      'it.each<[() => void]>([[() => {}]])("calls back", () => {});',
      'setup("signs the admin in", async () => {});',
    ].join("\n");
    expect(countTests(source).cases).toBe(3);
  });

  test("reads a JSX closing tag as markup, not the start of a regex", () => {
    const source = [
      'it("renders", () => { render(<p>one</p>); });',
      'it("renders again", () => { render(<p>two</p>); });',
    ].join("\n");
    expect(countTests(source).cases).toBe(2);
  });

  test("does not count a call written in a string, a template or a comment", () => {
    const source = [
      '// it("commented out", () => {});',
      '/* test("also", () => {}); */',
      "const text = 'it(\"quoted\", () => {})';",
      'const doc = `test("in a template ${it.skip}")`;',
      'it("the only one", () => {});',
    ].join("\n");
    expect(countTests(source)).toEqual(
      expect.objectContaining({ cases: 1, weakeners: expect.objectContaining({ skip: 0 }) }),
    );
  });
});
