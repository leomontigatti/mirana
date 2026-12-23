import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import {
  keepPhoneCharacters,
  parsePhone,
  parsePhoneEntry,
  phoneSpellings,
  splitPhone,
} from "#/lib/phones.ts";

describe("parsePhone", () => {
  it.each([
    ["0351 15 555-1234", "+5493515551234"],
    ["351 15 5551234", "+5493515551234"],
    ["0351-155551234", "+5493515551234"],
    ["351 5551234", "+543515551234"],
    ["0351 455-5123", "+543514555123"],
    ["011 15 5555-1234", "+5491155551234"],
    ["11 5555 1234", "+541155551234"],
    ["02966 15 45-5512", "+5492966455512"],
    ["(0351) 15 555-1234", "+5493515551234"],
    ["(0351) 455-5123", "+543514555123"],
    ["005493515551234", "+5493515551234"],
    ["+54 351 15 555 1234", "+5493515551234"],
    ["+54 (0351) 15 555-1234", "+5493515551234"],
    ["+54 9 351 555 1234", "+5493515551234"],
    ["+5493515551234", "+5493515551234"],
  ])("reads the Argentine number %s as %s", (input, phone) => {
    expect(parsePhone(input)).toBe(phone);
  });

  it("keeps a foreign number typed with its country prefix", () => {
    expect(parsePhone("+34 612 345 678")).toBe("+34612345678");
  });

  it.each([
    "15 555-1234",
    "555-1234",
    "12",
    "0351 12",
    "abc",
    "",
    "+34 12",
    "+54 12345",
    "0351 15 555-1234-9999",
  ])("reads %s as no phone", (input) => {
    expect(parsePhone(input)).toBeNull();
  });
});

describe("parsePhoneEntry", () => {
  it("reads 10 Argentine digits as a mobile, the spelling WhatsApp sends to", () => {
    expect(parsePhoneEntry({ country: "AR", number: "3515551234" })).toEqual({
      ok: true,
      phone: "+5493515551234",
    });
  });

  it.each(["351 555 1234", "351-5551234", "+543515551234", " 3515551234 "])(
    "refuses %s, which holds more than digits",
    (number) => {
      expect(parsePhoneEntry({ country: "AR", number })).toEqual({
        ok: false,
        reason: "notDigits",
      });
    },
  );

  it.each([
    ["351555123", "too short"],
    ["351155551234", "typed with its 15"],
    ["0351555123", "typed with the 0 of its area code"],
    ["1555512345", "a 15 with no area code"],
  ])("refuses the Argentine number %s, %s", (number) => {
    expect(parsePhoneEntry({ country: "AR", number })).toEqual({
      ok: false,
      reason: "wrongArgentineNumber",
    });
  });

  it.each(["AR", "other"] as const)(
    "refuses an empty number on %s as missing, not as wrong",
    (country) => {
      expect(parsePhoneEntry({ country, number: " " })).toEqual({
        ok: false,
        reason: "missingPhone",
      });
    },
  );

  it.each([
    ["+59899123456", "+59899123456"],
    ["+34612345678", "+34612345678"],
  ])("reads the international number %s, typed with its country code, as %s", (number, phone) => {
    expect(parsePhoneEntry({ country: "other", number })).toEqual({ ok: true, phone });
  });

  it.each([
    ["99123456", "no +"],
    ["+5989912", "7 digits"],
    ["+5989912345678901", "16 digits"],
    ["+598 99 123 456", "spaces"],
    ["+1 (202) 555-0123", "brackets and a dash"],
    ["+598991234ab", "letters"],
  ])("refuses the international number %s, %s", (number) => {
    expect(parsePhoneEntry({ country: "other", number })).toEqual({
      ok: false,
      reason: "invalidPhone",
    });
  });

  it("refuses an Argentine number typed under `Otro`", () => {
    expect(parsePhoneEntry({ country: "other", number: "+5493515551234" })).toEqual({
      ok: false,
      reason: "argentineAsOther",
    });
  });
});

describe("keepPhoneCharacters", () => {
  it.each([
    ["AR", "asdasd_-351 555-1234", "3515551234"],
    ["AR", "+5493515551234", "5493515551234"],
    ["other", "+598 99 123 456", "+59899123456"],
    ["other", "598+99abc", "59899"],
    ["other", "++598", "+598"],
  ])("keeps on %s only what its number may hold: %s as %s", (country, typed, kept) => {
    expect(keepPhoneCharacters(country, typed)).toBe(kept);
  });
});

describe("splitPhone", () => {
  it.each([
    ["+5493515551234", { country: "AR", number: "3515551234" }],
    ["+543515551234", { country: "AR", number: "3515551234" }],
    ["+541155551234", { country: "AR", number: "1155551234" }],
    ["+34612345678", { country: "other", number: "+34612345678" }],
  ])("splits %s into what the phone field shows", (phone, entry) => {
    expect(splitPhone(phone)).toEqual(entry);
  });

  it("opens an empty phone, a new guardian's, on Argentina with no number", () => {
    expect(splitPhone("")).toEqual({ country: "AR", number: "" });
  });

  it.each(["+5493515551234", "+34612345678", "+12025550123", "+35811323", "+358990900"])(
    "gives back %s when the split is saved unchanged",
    (phone) => {
      expect(parsePhoneEntry(splitPhone(phone))).toEqual({ ok: true, phone });
    },
  );
});

describe("phone round trips", () => {
  const digits = (minLength: number, maxLength: number) =>
    fc.string({ unit: fc.constantFrom(..."0123456789".split("")), minLength, maxLength });

  const savedPhone = fc
    .oneof(
      digits(10, 10).map((number) => ({ country: "AR" as const, number })),
      digits(6, 17).map((number) => ({ country: "other" as const, number: `+${number}` })),
    )
    .map(parsePhoneEntry)
    .filter((result) => result.ok)
    .map((result) => (result.ok ? result.phone : ""));

  const argentinePhone = fc
    .tuple(
      fc.constantFrom("+54", "+549"),
      fc.oneof(
        digits(8, 8).map((rest) => `11${rest}`),
        fc.tuple(fc.constantFrom("2", "3"), digits(9, 9)).map(([area, rest]) => `${area}${rest}`),
      ),
    )
    .map(([prefix, national]) => `${prefix}${national}`);

  // Catches a number that reopens on the other option, and a split that keeps
  // or drops the wrong mobile 9.
  it("reopens any phone the field saved and saves it back unchanged", async () => {
    await fc.assert(
      fc.property(savedPhone, (phone) => {
        expect(parsePhoneEntry(splitPhone(phone))).toEqual({ ok: true, phone });
      }),
      { numRuns: 1000 },
    );
  });

  // Catches a stored phone, which is how the app shows it, that search reads
  // as some other phone: the mobile's 9 or the area code lost in parsing.
  it("finds an Argentine phone when searched as stored", async () => {
    await fc.assert(
      fc.property(argentinePhone, (phone) => {
        const searched = parsePhone(phone);
        expect(searched === null ? [] : phoneSpellings(searched)).toContain(phone);
      }),
    );
  });

  // Catches a spelling list that swaps the phone for its other spelling, which
  // would hide a conversation stored as typed.
  it("spells every phone at least as itself", async () => {
    await fc.assert(
      fc.property(fc.oneof(savedPhone, argentinePhone, fc.string()), (phone) => {
        expect(phoneSpellings(phone)).toContain(phone);
      }),
    );
  });
});
