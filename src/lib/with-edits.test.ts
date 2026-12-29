import { expect, test } from "vite-plus/test";

import { withEdits, withPicks } from "#/lib/with-edits.ts";

test("saves the edited field and keeps what someone else changed in another", () => {
  const opened = { color: "teal", gridMinutes: "30" };
  expect(
    withEdits(opened, { ...opened, color: "rose" }, { color: "amber", gridMinutes: "20" }),
  ).toEqual({ color: "rose", gridMinutes: "20" });
});

test("a role taken away meanwhile does not come back with another's pick", () => {
  expect(
    withPicks(
      ["admin", "receptionist"],
      ["admin", "receptionist", "practitioner"],
      ["receptionist"],
    ),
  ).toEqual(["receptionist", "practitioner"]);
});

test("a role unpicked goes, and one given meanwhile stays", () => {
  expect(
    withPicks(["admin", "receptionist"], ["admin"], ["admin", "receptionist", "practitioner"]),
  ).toEqual(["admin", "practitioner"]);
});
