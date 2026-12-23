import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import { shiftDate } from "#/lib/schedules.ts";
import { clockTime } from "#/test-support/weekly-slots.ts";
import type { RangeEntry, TimeRange } from "#/lib/time-ranges.ts";

import {
  hasPassed,
  instantOf,
  rangeEntryLabel,
  rangeEntrySchema,
  toRangeEntry,
  toTimeRange,
} from "#/lib/time-ranges.ts";

const buenosAires = "America/Argentina/Buenos_Aires";

describe("turning an entry into a time range", () => {
  it("runs whole days from local midnight to the local midnight after the last day", () => {
    expect(
      toTimeRange({ kind: "days", firstDate: "2026-12-24", lastDate: "2026-12-25" }, buenosAires),
    ).toEqual({
      start: new Date("2026-12-24T03:00:00Z"),
      end: new Date("2026-12-26T03:00:00Z"),
    });
  });

  it("reads hours in the zone it is given", () => {
    expect(
      toTimeRange(
        { kind: "hours", start: "2026-11-06T14:00", end: "2026-11-06T20:00" },
        buenosAires,
      ),
    ).toEqual({
      start: new Date("2026-11-06T17:00:00Z"),
      end: new Date("2026-11-06T23:00:00Z"),
    });
  });

  it("keeps the minutes of the hours it reads", () => {
    expect(
      toTimeRange(
        { kind: "hours", start: "2026-11-06T14:30", end: "2026-11-06T14:45" },
        buenosAires,
      ),
    ).toEqual({
      start: new Date("2026-11-06T17:30:00Z"),
      end: new Date("2026-11-06T17:45:00Z"),
    });
  });

  it("starts a whole day with no midnight at the first minute it has", () => {
    const santiagoSkipsMidnight = "2026-09-06";
    expect(
      toTimeRange(
        { kind: "days", firstDate: santiagoSkipsMidnight, lastDate: santiagoSkipsMidnight },
        "America/Santiago",
      ).start,
    ).toEqual(new Date("2026-09-06T04:00:00Z"));
  });

  it("follows the zone's daylight-saving change across whole days", () => {
    const madridSummerTimeEnds = "2026-10-25";
    expect(
      toTimeRange(
        { kind: "days", firstDate: "2026-10-24", lastDate: madridSummerTimeEnds },
        "Europe/Madrid",
      ),
    ).toEqual({
      start: new Date("2026-10-23T22:00:00Z"),
      end: new Date("2026-10-25T23:00:00Z"),
    });
  });
});

describe("reading a time range back as an entry", () => {
  it("gives whole days when both ends fall on local midnight", () => {
    const entry = { kind: "days", firstDate: "2026-12-24", lastDate: "2026-12-25" } as const;
    expect(toRangeEntry(toTimeRange(entry, buenosAires), buenosAires)).toEqual(entry);
  });

  it("gives hours otherwise", () => {
    const entry = { kind: "hours", start: "2026-11-06T14:00", end: "2026-11-07T00:00" } as const;
    expect(toRangeEntry(toTimeRange(entry, buenosAires), buenosAires)).toEqual(entry);
  });
});

describe("validating an entry", () => {
  it("refuses hours whose start is not before their end", () => {
    const parsed = rangeEntrySchema.safeParse({
      kind: "hours",
      start: "2026-11-06T14:00",
      end: "2026-11-06T14:00",
    });
    expect(parsed.success).toBe(false);
  });

  it("refuses whole days whose last day is before the first", () => {
    const parsed = rangeEntrySchema.safeParse({
      kind: "days",
      firstDate: "2026-11-06",
      lastDate: "2026-11-05",
    });
    expect(parsed.success).toBe(false);
  });

  it("accepts a single whole day", () => {
    const parsed = rangeEntrySchema.safeParse({
      kind: "days",
      firstDate: "2026-11-06",
      lastDate: "2026-11-06",
    });
    expect(parsed.success).toBe(true);
  });
});

describe("an entry as the screens show it", () => {
  it.each<[RangeEntry, string]>([
    [{ kind: "days", firstDate: "2026-12-25", lastDate: "2026-12-25" }, "25/12/2026"],
    [
      { kind: "days", firstDate: "2026-12-24", lastDate: "2026-12-31" },
      "Del 24/12/2026 al 31/12/2026",
    ],
    [
      { kind: "hours", start: "2026-11-06T14:00", end: "2026-11-06T18:00" },
      "06/11/2026 de 14:00 a 18:00",
    ],
    [
      { kind: "hours", start: "2026-11-06T14:00", end: "2026-11-07T00:00" },
      "Del 06/11/2026 14:00 al 07/11/2026 00:00",
    ],
  ])("shows %o as %s", (entry, label) => {
    expect(rangeEntryLabel(entry)).toBe(label);
  });
});

describe("time range round trips", () => {
  const santiago = "America/Santiago";

  // Santiago's clocks go back at midnight on 2026-04-05 and skip midnight on
  // 2026-09-06, so these weeks hold a repeated hour and a missing midnight.
  // Ranges are built from local times, as the form enters them: the second
  // pass through the repeated hour has no local time of its own.
  const santiagoClockChangeWeeks = ["2026-03-31", "2026-09-01"];

  const localInstant = (timeZone: string) =>
    fc
      .tuple(
        fc.constantFrom(...santiagoClockChangeWeeks),
        fc.integer({ min: 0, max: 10 }),
        fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 24 * 60 - 1 })),
      )
      .map(([week, days, minutes]) =>
        instantOf(shiftDate(week, days), clockTime(minutes), timeZone),
      );

  const rangeIn = (timeZone: string): fc.Arbitrary<TimeRange> =>
    fc
      .tuple(localInstant(timeZone), localInstant(timeZone))
      .filter(([a, b]) => +a !== +b)
      .map(([a, b]) => (a < b ? { start: a, end: b } : { start: b, end: a }));

  // Catches a range read back a day short or long (the last day taken as the
  // end's own date), an hour off across a clock change, and an entry the form
  // would then refuse, such as a last day before the first.
  it.each([buenosAires, santiago])(
    "reads any range of local minutes in %s back as a valid entry for the same instants",
    async (timeZone) => {
      await fc.assert(
        fc.property(rangeIn(timeZone), (range) => {
          const entry = toRangeEntry(range, timeZone);
          expect(rangeEntrySchema.safeParse(entry).success).toBe(true);
          expect(toTimeRange(entry, timeZone)).toEqual(range);
        }),
        { numRuns: 1000 },
      );
    },
  );
});

describe("whether a start is gone", () => {
  const now = +new Date("2099-01-05T12:00:30Z");

  it("takes the minute in progress, and nothing before it", () => {
    expect(hasPassed(new Date("2099-01-05T12:00:00Z"), now)).toBe(false);
    expect(hasPassed(new Date("2099-01-05T11:59:00Z"), now)).toBe(true);
  });

  it("counts whole minutes, whatever seconds the start holds", () => {
    expect(hasPassed(new Date("2099-01-05T11:59:45Z"), now)).toBe(true);
    expect(hasPassed(new Date("2099-01-05T12:00:10Z"), now)).toBe(false);
  });
});
