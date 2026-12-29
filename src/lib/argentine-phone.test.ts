import { expect, test } from "vite-plus/test";

import {
  formatPhone,
  phoneDigits,
  phoneFieldValue,
  phoneProblem,
  phoneToSave,
} from "#/lib/argentine-phone.ts";

test.each([
  ["3515551234", "3515551234"],
  ["+54 9 351 555-1234", "3515551234"],
  ["+543515551234", "3515551234"],
  ["5493515551234", "3515551234"],
  ["0351 15 555-1234", "3515551234"],
  ["(0351) 155551234", "3515551234"],
  ["15 5555-1234", "1555551234"],
  ["11 15 5555-1234", "1155551234"],
  ["03547 15 55-1234", "3547551234"],
  ["351 555", "351555"],
  ["sin teléfono", ""],
  ["+230 212 3456", "002302123456"],
  ["(+230) 212 3456", "002302123456"],
  ["Tel: +54 9 351 555-1234", "3515551234"],
  ["351 555-1234 (Ana)", "3515551234"],
])("%s is typed as %s", (typed, digits) => {
  expect(phoneDigits(typed)).toBe(digits);
});

test("a number typed one key at a time ends at its ten digits", () => {
  for (const typed of ["5493515551234", "03515551234", "0351155551234", "351155551234"]) {
    let held = "";
    for (const key of typed) {
      held = phoneDigits(held + key);
    }
    expect(held).toBe("3515551234");
  }
});

test.each([
  ["+5491155551234", "11 5555-1234"],
  ["+5493515551234", "351 555-1234"],
  ["+5493547551234", "3547 55-1234"],
  ["5492944551234", "294 455-1234"],
  ["+59899123456", "+59899123456"],
  ["interno 12", "interno 12"],
  ["351 555-1234 (Ana)", "351 555-1234 (Ana)"],
  ["351 555-1234 #551234", "351 555-1234 #551234"],
  ["351 555-1234 / 351 555-9999", "351 555-1234 / 351 555-9999"],
])("%s reads %s", (saved, shown) => {
  expect(formatPhone(saved)).toBe(shown);
});

test("a phone goes to the field and back, and a foreign one as it was", () => {
  expect(phoneToSave(phoneFieldValue("+5493515551234"))).toBe("+5493515551234");
  expect(phoneToSave(phoneFieldValue("+59899123456"))).toBe("+59899123456");
  expect(phoneToSave(phoneFieldValue(null))).toBeNull();
});

test("a number short of its ten digits, or with no such area code, is a problem", () => {
  expect(phoneProblem("")).toBeNull();
  expect(phoneProblem("3515551234")).toBeNull();
  expect(phoneProblem("351555")).toBe("Ingresá 10 números.");
  expect(phoneProblem("1555551234")).toBe("Revisá el código de área.");
  expect(phoneToSave("351555")).toBeNull();
});
