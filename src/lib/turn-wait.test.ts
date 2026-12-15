import { describe, expect, it } from "vite-plus/test";

import { turnWaitOf } from "#/lib/turn-wait.ts";

const long = 8_000;
const short = 4_000;

function textWait(text: string) {
  return turnWaitOf({ type: "text", text });
}

describe("how long the assistant waits after the patient's last message", () => {
  it.each(["Hola", "¡Hola!", "buenas tardes", "ok", "dale gracias", "sí", "👍", "una pregunta"])(
    "waits long after %j, three words or fewer that ask nothing",
    (text) => {
      expect(textWait(text)).toBe(long);
    },
  );

  it.each([
    "Hola, ¿cómo estás?",
    "buenas tardes, qué tal?",
    "Buen día! Cómo andan?",
    "hola buenas, cómo va",
  ])("waits long after %j, a greeting that only asks how they are", (text) => {
    expect(textWait(text)).toBe(long);
  });

  it.each([
    "Hola, quiero más información",
    "Vi su anuncio en Instagram",
    "Me interesa",
    "quiero saber más",
  ])("waits long after %j, an ad's pre-filled text", (text) => {
    expect(textWait(text)).toBe(long);
  });

  it.each([
    "turno?",
    "¿Atienden OSDE",
    "cuándo es mi turno",
    "cuanto sale",
    "Hay lugar mañana",
    "Me interesa, ¿cuánto sale?",
  ])("waits short after %j, a question", (text) => {
    expect(textWait(text)).toBe(short);
  });

  it.each(["necesito cambiar el turno del jueves", "No me interesa cambiar el turno"])(
    "waits short after %j, a sentence of four words or more",
    (text) => {
      expect(textWait(text)).toBe(short);
    },
  );

  it.each(["image", "sticker", "reaction"])("waits long after a %s", (type) => {
    expect(turnWaitOf({ type, text: null })).toBe(long);
  });

  it.each(["audio", "document", "button", "location", "unsupported"])(
    "waits short after a %s",
    (type) => {
      expect(turnWaitOf({ type, text: null })).toBe(short);
    },
  );
});
