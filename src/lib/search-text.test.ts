import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import { matchFragments, wordMatches } from "#/lib/search-text.ts";

describe("the fragments that narrow a word's search", () => {
  // A few letters, so words share trigrams often and near misses come up.
  const word = fc.string({ unit: fc.constantFrom("a", "b", "c", "1"), minLength: 1, maxLength: 7 });

  // A patient's search name: normalized words, one space between them.
  const searchName = fc.array(word, { minLength: 1, maxLength: 4 }).map((words) => words.join(" "));

  // Catches a fragment the search name cannot hold, or one left out (the
  // word itself, for a word inside a longer one), which would filter out a
  // patient the scoring then matches.
  it("finds in a search name, padded with a space each side, a fragment of every word that matches it", async () => {
    await fc.assert(
      fc.property(word, searchName, (searched, name) => {
        fc.pre(wordMatches(searched, name));
        const padded = ` ${name} `;
        expect(matchFragments(searched).some((fragment) => padded.includes(fragment))).toBe(true);
      }),
      { numRuns: 2000 },
    );
  });
});
