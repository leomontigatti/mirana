import { commonRefusals } from "#/lib/refusal-text.ts";

/** What the room's and the office's forms say to each refusal of the server. */
export const officeRefusals = {
  ...commonRefusals,
  forbidden: { text: "Solo un administrador puede cambiar la sede y los consultorios." },
  notFound: { text: "Ya no encontramos lo que estás cambiando." },
  changed: { text: "Alguien lo cambió mientras tanto. Cerrá y volvé a abrirlo." },
};
