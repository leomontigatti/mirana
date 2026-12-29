import { phoneDigits } from "#/lib/argentine-phone.ts";

/** Text as a search compares it: accents and case aside. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();

const onlyDigits = (text: string) => text.replaceAll(/\D/g, "");

/**
 * Whether an option is what `query` looks for: all of its words in the option's texts, in any order,
 * or its digits in one of them, however either phone was written. An empty query matches everything.
 */
export function matchesOption(texts: readonly string[], query: string): boolean {
  const text = plain(texts.join(" "));
  const words = plain(query).split(/[\s-]+/);
  if (words.every((word) => text.includes(word))) {
    return true;
  }
  // A query with letters in it is not a number, whatever digits it has.
  if (!/\d/.test(query) || /\p{L}/u.test(query)) {
    return false;
  }
  // Against what is saved as written too: the start of a number, such as `+54 9 351`, is not one whose
  // code can be told apart. A whole foreign one can, and never matches an Argentine one.
  const digits = phoneDigits(query);
  return texts.some((one) => phoneDigits(one).includes(digits) || onlyDigits(one).includes(digits));
}
