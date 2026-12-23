import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import { splitReply, typingPauseOf } from "#/lib/reply-pacing.ts";

describe("splitting a reply into messages", () => {
  it("sends each paragraph as its own message", () => {
    expect(splitReply("Hola Martina.\n\nTu turno es el lunes a las 9.", { whole: false })).toEqual([
      "Hola Martina.",
      "Tu turno es el lunes a las 9.",
    ]);
  });

  it("sends a reply of four paragraphs as three messages, the last two together", () => {
    const reply = "Uno.\n\nDos.\n\nTres.\n\nCuatro.";

    expect(splitReply(reply, { whole: false })).toEqual(["Uno.", "Dos.", "Tres.\n\nCuatro."]);
  });

  it("keeps a paragraph's lines together", () => {
    const reply = "Hola.\n\nTu turno es el lunes.\nTe esperamos.\nHasta pronto.";

    expect(splitReply(reply, { whole: false })).toEqual([
      "Hola.",
      "Tu turno es el lunes.\nTe esperamos.\nHasta pronto.",
    ]);
  });

  it("ignores the blank lines around and between paragraphs", () => {
    expect(splitReply("\n\nUno.\n \n\n\nDos.\n\n", { whole: false })).toEqual(["Uno.", "Dos."]);
  });

  it("keeps a reply whole when it holds a proposal", () => {
    const reply = "Te propongo pasarlo al martes 10:30 con Juan.\n\nMe confirmás?";

    expect(splitReply(reply, { whole: true })).toEqual([reply]);
  });
});

describe("how long the assistant types a message", () => {
  it("types a longer message for longer, between a short pause and a few seconds", () => {
    const pauses = ["Sí.", "x".repeat(60), "x".repeat(120), "x".repeat(600)].map(typingPauseOf);

    expect(pauses).toEqual([1_575, 3_000, 4_500, 6_000]);
  });
});

describe("splitting any reply with words", () => {
  const line = fc
    .string({ unit: fc.constantFrom("a", "b", " ", "\t"), minLength: 1, maxLength: 6 })
    .filter((text) => text.trim() === text && text.length > 0);
  const paragraph = fc.array(line, { minLength: 1, maxLength: 3 }).map((lines) => lines.join("\n"));
  const blank = fc.constantFrom("\n\n", "\n \n", "\n\t\n\n", "\n\n\n");
  const reply = fc
    .tuple(fc.array(paragraph, { minLength: 1, maxLength: 6 }), blank, blank)
    .map(([paragraphs, between, around]) => ({
      paragraphs,
      text: `${around}${paragraphs.join(between)}${around}`,
    }));

  // Catches a split past the cap, an empty message from a blank line, and
  // paragraphs dropped, repeated or sent out of order.
  it("sends at most three messages, none empty, with the paragraphs in their order", async () => {
    await fc.assert(
      fc.property(reply, ({ paragraphs, text }) => {
        const messages = splitReply(text, { whole: false });
        expect(messages.length).toBeLessThanOrEqual(3);
        expect(messages.every((message) => message.trim().length > 0)).toBe(true);
        expect(messages.flatMap((message) => message.split("\n\n"))).toEqual(paragraphs);
      }),
      { numRuns: 1000 },
    );
  });
});
