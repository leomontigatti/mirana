// How long the assistant waits after the patient's last message before its
// turn runs (docs/domain/assistant.md § Pace). A message that leaves the
// burst open gets the long wait, since another one almost always follows it;
// anything else, the short one. Each new message restarts the wait, so the
// one that closes the burst decides it. A message the rule misjudges is only
// answered a little earlier or later.

export const longTurnWaitMs = 8_000;

const shortTurnWaitMs = 4_000;

/** The types that come before the words: a photo, a sticker, a reaction. */
const openingTypes = new Set(["image", "sticker", "reaction"]);

/** A greeting alone, or one that only asks how they are. */
const greetingOnly =
  /^(?:(?:hola+|holis|buen(?:[oa]s?)?|dias?|tardes|noches|saludos|que tal|como (?:estas|esta|estan|andas|anda|andan|va|te va|le va|les va))\s*)+$/u;

/** The text WhatsApp fills in when the patient taps an ad, the whole message, after a greeting or not. */
const adText =
  /^(?:(?:hola+|buen(?:[oa]s?)?|dias?|tardes|noches)\s+)*(?:(?:quiero )?mas info(?:rmacion)?|quiero saber mas|me interesa|vi (?:su|tu|el) (?:anuncio|publicacion)(?: en (?:instagram|facebook))?)$/u;

const questionWords = new Set([
  "que",
  "cuando",
  "cuanto",
  "cuanta",
  "cuantos",
  "cuantas",
  "donde",
  "como",
  "cual",
  "cuales",
  "quien",
  "quienes",
  "por",
  "hay",
  "tienen",
  "puedo",
]);

/** Lowercase words without accents or punctuation. */
function wordsOf(text: string): string[] {
  return text
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}

/** How long to wait after `message`, the patient's last one, in milliseconds. */
export function turnWaitOf(message: { type: string; text: string | null }): number {
  if (message.type !== "text") {
    return openingTypes.has(message.type) ? longTurnWaitMs : shortTurnWaitMs;
  }
  const text = message.text ?? "";
  const words = wordsOf(text);
  const plain = words.join(" ");
  if (greetingOnly.test(plain)) {
    return longTurnWaitMs;
  }
  const asks = /[?¿]/u.test(text) || (words[0] !== undefined && questionWords.has(words[0]));
  if (asks) {
    return shortTurnWaitMs;
  }
  return adText.test(plain) || words.length <= 3 ? longTurnWaitMs : shortTurnWaitMs;
}
