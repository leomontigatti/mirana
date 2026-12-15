import { describe, expect, it } from "vite-plus/test";

import type { AssistantReadiness } from "#/lib/assistant-readiness.ts";

import {
  requirementsCopy,
  seeLinkParts,
  summaryText,
} from "#/routes/_app/whatsapp/configuracion/-assistant-status-copy.ts";

const ready: AssistantReadiness = {
  number: "ok",
  model: "ok",
  handoff: "ok",
  booking: { status: "ok", services: 4, practitioners: 3 },
  templates: "ok",
};

function descriptionOf(id: string, readiness: AssistantReadiness, contacts: string[] = []) {
  return requirementsCopy(readiness, contacts).find((one) => one.id === id)?.description;
}

describe("the assistant's status", () => {
  it("counts the medical services patients can book and their practitioners, one or more", () => {
    expect(descriptionOf("booking", ready)).toBe(
      "Pueden reservar 4 prestaciones, con 3 profesionales.",
    );
    expect(
      descriptionOf("booking", {
        ...ready,
        booking: { status: "ok", services: 1, practitioners: 1 },
      }),
    ).toBe("Pueden reservar 1 prestación, con 1 profesional.");
  });

  it("names the handoff contacts who receive the handoffs, one or several", () => {
    expect(descriptionOf("handoff", ready, ["Ana Pérez"])).toBe(
      "Ana Pérez recibe las derivaciones que no son de un turno.",
    );
    expect(descriptionOf("handoff", ready, ["Ana Pérez", "Juan Gómez", "Rita Paz"])).toBe(
      "Ana Pérez, Juan Gómez y Rita Paz reciben las derivaciones que no son de un turno.",
    );
  });

  it("says how many points are left, or that the assistant can do everything", () => {
    expect(summaryText(0)).toBe("El asistente puede responder, dar turnos y derivar.");
    expect(summaryText(1)).toBe(
      "Falta resolver 1 punto para que el asistente haga todo lo que puede. Mientras tanto funciona como dice ese punto.",
    );
    expect(summaryText(3)).toBe(
      "Faltan resolver 3 puntos para que el asistente haga todo lo que puede. Mientras tanto funciona como dice cada uno.",
    );
  });

  it("joins the pages to see as Ver a, b y c", () => {
    const pages = (names: string[]) =>
      seeLinkParts(names.map((label) => ({ label, to: "/personal" as const })))
        .map((part) => `${part.before}${part.link.label}`)
        .join("");

    expect(pages(["plantillas"])).toBe(" Ver plantillas");
    expect(pages(["prestaciones", "horarios"])).toBe(" Ver prestaciones y horarios");
    expect(pages(["prestaciones", "personal", "horarios"])).toBe(
      " Ver prestaciones, personal y horarios",
    );
  });
});
