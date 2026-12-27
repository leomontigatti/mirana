import { describe, expect, test } from "vite-plus/test";

import { countTests, testEditProblems } from "./check-test-edits.ts";

const file = (path: string, source: string) => ({ path, source });

const twoCases = `describe("replying", () => {
  it("sends a reply", () => {});
  describe("when closed", () => {
    it("refuses the reply", () => {});
  });
});
`;

describe("test-protection gate", () => {
  const passes = (before: string, after: string) => {
    const path = "src/reply.test.ts";
    expect(testEditProblems([{ before: file(path, before), after: file(path, after) }])).toEqual(
      [],
    );
  };

  test("passes a test added to a file on main", () => {
    passes(twoCases, `${twoCases}it("c", () => {});`);
  });

  test("passes a test whose body changed", () => {
    passes(twoCases, twoCases.replace("{});", "{ expect(1).toBe(1); });"));
  });

  test("passes a new test file", () => {
    const after = file("src/inbox.test.tsx", 'test("shows the inbox", () => {});');
    expect(testEditProblems([{ after }])).toEqual([]);
  });

  const table = (rows: string) => `it.each<[number, string]>(${rows})("reads %s", () => {});`;
  const twoRows = table('[[1, "a"], [2, "b, c"]]');

  test("reports a row removed from a test's table", () => {
    const path = "src/reply.test.ts";
    expect(
      testEditProblems([{ before: file(path, twoRows), after: file(path, table('[[1, "a"]]')) }]),
    ).toEqual(["src/reply.test.ts: 2 test cases on origin/main, 1 here."]);
  });

  test("reports the case lost when a table becomes one plain test", () => {
    const path = "src/reply.test.ts";
    expect(
      testEditProblems([{ before: file(path, twoRows), after: file(path, 'it("a", () => {});') }]),
    ).toEqual(["src/reply.test.ts: 2 test cases on origin/main, 1 here."]);
  });

  test("reports a row removed from one table while another is given a name", () => {
    const path = "src/reply.test.ts";
    const after = `${table("rows")}\n${table('[[1, "a"]]')}`;
    expect(
      testEditProblems([
        { before: file(path, `${twoRows}\n${twoRows}`), after: file(path, after) },
      ]),
    ).toHaveLength(1);
  });

  test("reports a row removed from a table while a plain test takes a named one", () => {
    const path = "src/reply.test.ts";
    const before = `${twoRows}\nit("c", () => {});`;
    const after = `${table('[[1, "a"]]')}\n${table("rows")}`;
    expect(
      testEditProblems([{ before: file(path, before), after: file(path, after) }]),
    ).toHaveLength(1);
  });

  test("passes a row moved to a test of its own, and a table written as plain tests", () => {
    passes(twoRows, `${table('[[1, "a"]]')}\nit("reads b, c", () => {});`);
    passes(twoRows, 'it("a", () => {});\nit("b", () => {});');
  });

  test("passes a table that gained a row, a trailing comma or other line breaks", () => {
    passes(twoRows, table('[\n[1, "a"],\n[2, "b, c"],\n]'));
    passes(twoRows, table('[[1, "a"], [2, "b"], [3, "c"]]'));
  });

  test("passes a table given a name", () => {
    passes(twoRows, table("rows"));
  });

  test("reports a deleted test file, unit, Workers or e2e, and not a deleted helper", () => {
    const problems = testEditProblems(
      [
        "src/organization/outbox.workers.test.ts",
        "scripts/check-labels.test.ts",
        "tests/e2e/smoke.spec.ts",
        "tests/e2e/auth.setup.ts",
        "src/organization/organization.test-support.ts",
        "src/reply.ts",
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
    const path = "src/reply.test.ts";
    const fewer = twoCases.replace(/\s*it\("refuses[^\n]*/, "");
    expect(testEditProblems([{ before: file(path, twoCases), after: file(path, fewer) }])).toEqual([
      "src/reply.test.ts: 2 test cases on origin/main, 1 here.",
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
    const path = "tests/e2e/reply.spec.ts";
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
        `tests/e2e/reply.spec.ts: adds \`.${weakener}\` (0 on origin/main, 1 here).`,
        `src/new.test.ts: adds \`.${weakener}\` (0 on origin/main, 1 here).`,
      ]);
    }
  });

  test("passes a skip that was already on main", () => {
    const path = "src/reply.test.ts";
    const skipped = twoCases.replace('it("sends', 'it.skip("sends');
    expect(testEditProblems([{ before: file(path, skipped), after: file(path, skipped) }])).toEqual(
      [],
    );
  });
});

describe("counting test cases", () => {
  test("counts a parametrised declaration once", () => {
    const source = [
      'test.each([[1], [2]])("adds %i", (n) => {});',
      "it.concurrent.each`",
      "  a | b",
      "  ${1} | ${2}",
      '`("adds $a", () => {});',
    ].join("\n");
    expect(countTests(source).cases).toBe(2);
  });

  test("counts no hook, step, group or regular expression's `test`", () => {
    const source = [
      "test.beforeEach(() => {});",
      'await test.step("one", () => {});',
      'test.describe("group", () => { test.use({}); });',
      "if (/^it\\(/.test(name)) found.test(name);",
    ].join("\n");
    expect(countTests(source).cases).toBe(0);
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
