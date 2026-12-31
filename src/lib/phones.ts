// Phones are typed in the phone field, Argentina's 10 digits or another
// country's whole international number, and stored in E.164, the format
// WhatsApp needs (docs/domain/patients.md).

export type PhoneEntryRefusal =
  | "missingPhone"
  | "notDigits"
  | "wrongArgentineNumber"
  | "invalidPhone"
  | "argentineAsOther";

export type PhoneResult = { ok: true; phone: string } | { ok: false; reason: PhoneEntryRefusal };

/** The phone field's two options: Argentina, `+54`, and any other country, `Otro`. */
export type PhoneCountry = "AR" | "other";

export interface PhoneEntry {
  /** A `PhoneCountry`; anything but `AR` is read as `other`. */
  country: string;
  number: string;
}

export const emptyPhoneEntry: PhoneEntry = { country: "AR", number: "" };

/** What `PhoneInput` holds, its ten digits or a foreign number whole, as the server takes a phone. */
export const phoneEntryOf = (value: string): PhoneEntry => ({
  country: value.startsWith("+") ? "other" : "AR",
  number: value,
});

/** The 10 digits of an Argentine number: the area code without its `0`, the number without its `15`. */
const argentineNumber = /^(?:11\d{8}|[23]\d{9})$/;

const internationalNumber = /^\+\d{8,15}$/;

/** What a person types between the digits of a phone searched for. */
const separators = /[\s().-]/g;

export function parsePhoneEntry(entry: PhoneEntry): PhoneResult {
  const { number } = entry;
  if (number.trim() === "") {
    return { ok: false, reason: "missingPhone" };
  }
  if (entry.country === "AR") {
    if (!/^\d+$/.test(number)) {
      return { ok: false, reason: "notDigits" };
    }
    return argentineNumber.test(number)
      ? { ok: true, phone: `+549${number}` }
      : { ok: false, reason: "wrongArgentineNumber" };
  }
  if (!internationalNumber.test(number)) {
    return { ok: false, reason: "invalidPhone" };
  }
  return number.startsWith("+54")
    ? { ok: false, reason: "argentineAsOther" }
    : { ok: true, phone: number };
}

/**
 * What a phone field's number keeps of what is typed or pasted: digits, and for
 * another country also the `+` that starts it.
 */
export function keepPhoneCharacters(country: string, typed: string): string {
  const digits = typed.replace(/\D/g, "");
  return country !== "AR" && typed.trimStart().startsWith("+") ? `+${digits}` : digits;
}

/**
 * A stored E.164 phone as its phone field shows it again: an Argentine one as
 * its 10 digits, without the `9` of a mobile; any other as it is stored.
 */
export function splitPhone(phone: string): PhoneEntry {
  if (phone === "" || phone.startsWith("+54") || !phone.startsWith("+")) {
    const national = phone.replace(/^\+54/, "").replace(/\D/g, "");
    return { country: "AR", number: national.replace(/^9(?=\d{10}$)/, "") };
  }
  return { country: "other", number: phone };
}

/**
 * The E.164 phone a search text spells, typed any local way (`0351 15 555-1234`,
 * `3515551234`) or with its `+`; a number with no `+` is read as Argentine.
 * Null when the text is no phone.
 */
export function parsePhone(input: string): string | null {
  const typed = input.trim().replace(/^00/, "+");
  if (!typed.startsWith("+")) {
    return localPhone(typed);
  }
  const phone = typed.replace(separators, "");
  if (!internationalNumber.test(phone)) {
    return null;
  }
  const mobile = /^\+549(\d{10})$/.exec(phone)?.[1];
  if (mobile !== undefined) {
    return argentineNumber.test(mobile) ? phone : null;
  }
  return phone.startsWith("+54") ? localPhone(typed.replace(/^\+[\s(]*54\)?/, "")) : phone;
}

/** The E.164 phone of an Argentine number typed the local way, with or without its `0` and `15`. */
function localPhone(typed: string): string | null {
  if (!/^[\d\s().-]+$/.test(typed)) {
    return null;
  }
  const local = typed.trim().replace(/^(\(?)0/, "$1");
  const digits = local.replace(/\D/g, "");
  if (argentineNumber.test(digits)) {
    return `+54${digits}`;
  }
  const mobile = withoutFifteen(local, digits);
  return mobile === null ? null : `+549${mobile}`;
}

/**
 * The 10 digits of a mobile typed the local way, its `15` after an area code of
 * two to four digits; where the typed spaces mark the `15`, that one.
 */
function withoutFifteen(typed: string, digits: string): string | null {
  if (digits.length !== 12) {
    return null;
  }
  const candidates = [2, 3, 4].flatMap((area) => {
    const national = digits.slice(0, area) + digits.slice(area + 2);
    return digits.slice(area, area + 2) === "15" && argentineNumber.test(national)
      ? [{ area, national }]
      : [];
  });
  const marked = candidates.find(({ area }) =>
    new RegExp(`^\\D*(?:\\d\\D*){${area}}\\D*?[\\s-]15`).test(typed),
  );
  return (marked ?? candidates[0])?.national ?? null;
}

export function phoneSpellings(phone: string): string[] {
  const argentine = /^\+54(9?)(\d+)$/.exec(phone);
  if (!argentine) {
    return [phone];
  }
  const [, mobile, national] = argentine;
  return mobile ? [phone, `+54${national}`] : [phone, `+549${national}`];
}

/** An E.164 phone with all but its last four digits hidden, for a record that must not hold it. */
export function maskPhone(phone: string): string {
  const shown = phone.slice(-4);
  return phone.slice(0, -4).replace(/\d/g, "•") + shown;
}
