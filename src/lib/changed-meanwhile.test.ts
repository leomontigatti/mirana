import { expect, test } from "vite-plus/test";

import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";

const opened = { id: "a", entry: { kind: "days", lastDate: "2031-03-12" } };
const other = { ...opened, id: "b" };

test("a record is saved over only while it is as it was opened", () => {
  expect(changedMeanwhile(opened, [other, structuredClone(opened)])).toBeNull();
  const extended = { ...opened, entry: { ...opened.entry, lastDate: "2031-03-14" } };
  expect(changedMeanwhile(opened, [other, extended])).toMatchObject({ reason: "changed" });
  expect(changedMeanwhile(opened, [other])).toMatchObject({ reason: "notFound" });
});

test("how the form's own tries may have left it is not someone else's change", () => {
  const guardian = { id: "a", name: "Ana", phone: "1" };
  const saved = { ...guardian, name: "Anita", phone: "2" };
  expect(changedMeanwhile(guardian, [guardian], [saved])).toBeNull();
  expect(changedMeanwhile(guardian, [saved], [saved])).toBeNull();
  // Half of each is neither: someone put the phone back.
  const mixed = { ...saved, phone: "1" };
  expect(changedMeanwhile(guardian, [mixed], [saved])).toMatchObject({ reason: "changed" });
});
