import { describe, expect, it } from "vite-plus/test";

import { entryValues } from "#/components/range-entry-values.ts";
import { requiredText } from "#/lib/form-text.ts";

import { closureProblems } from "#/routes/_app/cierres/-closure-problems.ts";

const days = entryValues(null, "");
const hours = { ...days, kind: "hours" as const };

describe("what a closure's form refuses", () => {
  it("says every empty field of its kind at once, and none of the other kind's", () => {
    expect([...closureProblems(days).keys()]).toEqual(["firstDate", "lastDate"]);
    const wrong = closureProblems({ ...hours, startDate: "2027-02-01" });
    expect([...wrong.keys()].toSorted()).toEqual(["endDate", "endTime", "startTime"]);
    expect(new Set(wrong.values())).toEqual(new Set([requiredText]));
  });

  it("puts a range that ends before it starts under where it ends", () => {
    const back = { ...days, firstDate: "2027-02-05", lastDate: "2027-02-01" };
    expect([...closureProblems(back).keys()]).toEqual(["lastDate"]);
    const sameDay = { startDate: "2027-02-01", endDate: "2027-02-01" };
    const late = { ...hours, ...sameDay, startTime: "12:00", endTime: "10:00" };
    expect([...closureProblems(late).keys()]).toEqual(["endTime"]);
  });

  it("puts a day that does not exist under the date, though its time is right", () => {
    const wrong = { ...hours, startDate: "31/02/2027", startTime: "10:00" };
    const full = { ...wrong, endDate: "2027-03-01", endTime: "10:00" };
    expect([...closureProblems(full).keys()]).toEqual(["startDate"]);
  });

  it("takes a closure that is right", () => {
    const right = { ...days, firstDate: "2027-02-01", lastDate: "2027-02-01" };
    expect(closureProblems(right).size).toBe(0);
  });
});
