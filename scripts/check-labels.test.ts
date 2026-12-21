import { describe, expect, test } from "vite-plus/test";

import { checkLabels, findLabelReferencesInSource } from "./check-labels.ts";

const filePath = ".github/workflows/example.yml";

function labelsIn(contents: string): string[] {
  return findLabelReferencesInSource({ contents, filePath }).map((reference) => reference.label);
}

describe("label references", () => {
  test("reads the gh flag forms, quoted, bare and comma-separated", () => {
    expect(
      labelsIn(`gh issue edit "$N" --remove-label "priority:next" --add-label 'priority:parked'`),
    ).toEqual(["priority:next", "priority:parked"]);
    expect(labelsIn(`gh issue create --label needs-triage`)).toEqual(["needs-triage"]);
    expect(labelsIn(`gh issue list --label=bug,chore`)).toEqual(["bug", "chore"]);
  });

  test("reads a flag and its value split across an argv array", () => {
    expect(labelsIn(`gh([\n  "issue",\n  "--label",\n  "needs-triage",\n]);`)).toEqual([
      "needs-triage",
    ]);
  });

  test("reads workflow conditions and jq equality", () => {
    expect(labelsIn(`if: github.event.label.name == 'allow-test-edits'`)).toEqual([
      "allow-test-edits",
    ]);
    expect(labelsIn(`select(startswith("priority:") or . == "bug" or . == "chore")`)).toEqual([
      "bug",
      "chore",
    ]);
  });

  test("reads a prefixed label anywhere, since those names are never prose", () => {
    expect(labelsIn(`const kept = ["priority:next", "source:architecture-review"];`)).toEqual([
      "priority:next",
      "source:architecture-review",
    ]);
  });

  test("reports each reference once, with its line", () => {
    const references = findLabelReferencesInSource({
      contents: `name: x\n  --add-label "priority:later"`,
      filePath,
    });

    expect(references).toEqual([{ filePath, label: "priority:later", lineNumber: 2 }]);
  });

  test("in markdown, reads the code and not the prose around it", () => {
    const markdown = "docs/agents/example.md";
    const read = (contents: string) =>
      findLabelReferencesInSource({ contents, filePath: markdown }).map(
        (reference) => reference.label,
      );

    // A sentence that mentions the flag is not a command: without this the word
    // after it reads as a label and a doc edit fails CI over English.
    expect(read(`Use --label to filter, or pass --label when you need it.`)).toEqual([]);
    expect(read("The queue is `gh issue list --label priority:next`.")).toEqual(["priority:next"]);
    expect(
      read("Then run it:\n\n```bash\ngh issue edit 1 --add-label needs-triage\n```\n"),
    ).toEqual(["needs-triage"]);
    // Two code spans are two commands: the prose between them does not join
    // a flag in one to a word in the next.
    expect(read("Use `--label` to filter a `gh issue list` command.")).toEqual([]);
    expect(read('Compare `. == "bgu"` in jq.')).toEqual(["bgu"]);
    // Prose still reports the line the code sits on.
    expect(
      findLabelReferencesInSource({
        contents: "Some prose about labels.\nTriage adds `priority:later` here.",
        filePath: markdown,
      }),
    ).toEqual([{ filePath: markdown, label: "priority:later", lineNumber: 2 }]);
  });

  // Each of these reads like a label to a naive grep and is not one.
  test("ignores variables, placeholders and families", () => {
    expect(labelsIn(`--add-label "$label"`)).toEqual([]);
    expect(labelsIn(`--label priority:<p> ...`)).toEqual([]);
    expect(labelsIn(`the \`priority:*\` labels and \`source:\``)).toEqual([]);
    expect(labelsIn(`with appropriate \`--label\` filters`)).toEqual([]);
  });
});

describe("label check", () => {
  test("fails a misspelled label", () => {
    const violations = checkLabels({
      files: [
        {
          contents: `--add-label "priority:nxet"\n--add-label "priority:next"`,
          filePath,
        },
      ],
      known: ["priority:next"],
    });

    expect(violations).toEqual([{ filePath, label: "priority:nxet", lineNumber: 1 }]);
  });
});
