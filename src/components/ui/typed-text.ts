// What a date's or a time's box holds for what is typed in it. The form holds `YYYY-MM-DD` and
// `HH:MM`; the box shows `dd/mm/aaaa` and `HH:mm`, whatever the browser's language. Text that names
// no date or time is held as typed, so the form refuses it instead of saving the field empty.

/** How one kind of box reads and writes its text. */
export interface TypedText {
  /** The text as the box keeps it: its separators are put in for digits alone. */
  mask: (text: string) => string;
  /** The value the text names, or `null` when it names none. */
  parse: (text: string) => string | null;
  /** The value as the box writes it. */
  show: (value: string) => string;
}

/**
 * Digits in segments of `lengths`: a typed separator ends a segment early, and a digit past a full
 * one starts the next. Anything else is dropped, and so is what goes past the last segment.
 */
function maskSegments(text: string, separator: string, lengths: readonly number[]): string {
  const segments = [""];
  for (const char of text) {
    const last = segments.length - 1;
    const segment = segments[last] ?? "";
    const hasRoom = segments.length < lengths.length;
    if (char === separator && segment !== "" && hasRoom) {
      segments.push("");
    } else if (/\d/.test(char)) {
      if (segment.length < (lengths[last] ?? 0)) {
        segments[last] = segment + char;
      } else if (hasRoom) {
        segments.push(char);
      }
    }
  }
  return segments.join(separator);
}

/** Whether `value` is a calendar date, `YYYY-MM-DD`, rather than text that names none. */
export function isDate(value: string): boolean {
  const [, year, month, day] = (/^(\d{4})-(\d{2})-(\d{2})$/.exec(value) ?? []).map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Whether `value` is a time, `HH:MM`, rather than text that names none. */
export const isTime = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export const dateText: TypedText = {
  mask: (text) => maskSegments(text, "/", [2, 2, 4]),
  parse(text) {
    const [, day = "", month = "", year = ""] = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text) ?? [];
    const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isDate(value) ? value : null;
  },
  show: (value) => (isDate(value) ? value.split("-").toReversed().join("/") : value),
};

export const timeText: TypedText = {
  mask: (text) => maskSegments(text, ":", [2, 2]),
  parse(text) {
    const value = text.padStart(5, "0");
    return isTime(value) ? value : null;
  },
  show: (value) => value,
};

/** What the form holds for `text`: the value it names, nothing, or the text itself. */
export const typedValue = (kind: TypedText, text: string) => kind.parse(text) ?? text;

/** What the box shows: the text being typed while it stands for `value`, else `value` written. */
export const shownText = (kind: TypedText, draft: string | null, value: string) =>
  draft !== null && typedValue(kind, draft) === value ? draft : kind.show(value);
