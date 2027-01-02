import { describe, expect, it } from "vite-plus/test";

import type { MenuPage } from "#/components/ui/sidebar.tsx";
import { isCurrentPath, isWhatsappPath, navFor, sectionOf } from "#/components/app-nav.ts";

const counts = (toReschedule: number | null) => ({ toReschedule, unreadConversations: 2 });

const on = { whatsappOn: true };

describe("the menu a member sees", () => {
  it("leaves the admin's screens out for anyone else", () => {
    const administration = navFor(["receptionist", "practitioner"], counts(0), on).at(-1)!;

    expect(administration.items.map((item) => item.label)).toEqual(["Consultorios", "Cierres"]);
  });

  it("keeps them for a member who is an admin among other roles", () => {
    const administration = navFor(["practitioner", "admin"], counts(0), on).at(-1)!;

    expect(administration.items.map((item) => item.label)).toContain("Personal");
  });

  it("counts the list on its link, and drops the link when the count is refused", () => {
    const page = (count: number | null) =>
      navFor(["practitioner"], counts(count), on)[0]!.items.find(
        (item): item is MenuPage => "to" in item && item.to === "/a-reprogramar",
      );

    expect(page(3)?.count?.value).toBe(3);
    expect(page(null)).toBeUndefined();
  });

  it("counts the unread conversations on the inbox's link, in grey: none waits on someone by itself", () => {
    const inbox = navFor(["receptionist"], counts(0), on)[0]!.items.find(
      (item): item is MenuPage => "to" in item && item.to === "/conversaciones",
    );

    expect(inbox?.count).toEqual({ value: 2, words: "sin leer" });
  });

  it("leaves the inbox and the WhatsApp folder out while the deployment has WhatsApp off", () => {
    const labels = (whatsappOn: boolean) =>
      navFor(["admin"], counts(0), { whatsappOn })
        .flatMap((group) => group.items)
        .map((item) => item.label);

    expect(labels(true)).toEqual(expect.arrayContaining(["Conversaciones", "WhatsApp"]));
    expect(labels(false)).not.toContain("Conversaciones");
    expect(labels(false)).not.toContain("WhatsApp");
    expect(labels(false)).toContain("Agenda");
  });

  it("leaves the notifications out of the sidebar", () => {
    const links = navFor(["admin"], counts(0), on).flatMap((group) => group.items);

    expect(links.some((item) => "to" in item && item.to === "/notificaciones")).toBe(false);
  });
});

describe("the screens WhatsApp off redirects away from", () => {
  it("are the inbox, the conversations, WhatsApp's settings and templates, and the notifications", () => {
    for (const path of [
      "/conversaciones",
      "/conversaciones/abc",
      "/whatsapp/configuracion/reglas",
      "/whatsapp/plantillas/nueva",
      "/notificaciones",
    ]) {
      expect(isWhatsappPath(path)).toBe(true);
    }
  });

  it("are not the others, a path that only starts with the same letters included", () => {
    for (const path of ["/agenda", "/pacientes/abc", "/conversacionesx", "/whatsappx"]) {
      expect(isWhatsappPath(path)).toBe(false);
    }
  });
});

describe("the breadcrumbs' section", () => {
  it("names a page outside the menu by its own label", () => {
    expect(sectionOf("/notificaciones")).toEqual([
      { label: "Notificaciones", to: "/notificaciones" },
    ]);
    expect(sectionOf("/cambiar-contrasena")).toEqual([
      { label: "Cambiar contraseña", to: "/cambiar-contrasena" },
    ]);
  });

  it("names a link's page", () => {
    expect(sectionOf("/horarios/1")).toEqual([{ label: "Horarios", to: "/horarios" }]);
  });

  it("names a folder's page under the folder, which is no page", () => {
    expect(sectionOf("/whatsapp/plantillas/nueva")).toEqual([
      { label: "WhatsApp" },
      { label: "Plantillas", to: "/whatsapp/plantillas" },
    ]);
  });
});

describe("the WhatsApp group", () => {
  const whatsapp = () => {
    const item = navFor(["admin"], counts(0), on)
      .at(-1)!
      .items.find((one) => one.label === "WhatsApp")!;
    if (!("entries" in item)) {
      throw new Error("WhatsApp is a link, not a group");
    }
    return item;
  };

  it("is a group of its two pages, with no page of its own", () => {
    const group = whatsapp();

    expect(group).not.toHaveProperty("to");
    expect(group.entries).toEqual([
      { label: "Configuración", to: "/whatsapp/configuracion" },
      { label: "Plantillas", to: "/whatsapp/plantillas" },
    ]);
  });

  it("is an admin's only", () => {
    const administration = navFor(["receptionist"], counts(0), on).at(-1)!;

    expect(administration.items.some((item) => item.label === "WhatsApp")).toBe(false);
  });
});

describe("the current link", () => {
  it("holds for its page and the pages under it, not for a longer name", () => {
    expect(isCurrentPath("/consultorios", "/consultorios")).toBe(true);
    expect(isCurrentPath("/consultorios/sede", "/consultorios")).toBe(true);
    expect(isCurrentPath("/consultorios-viejos", "/consultorios")).toBe(false);
  });
});
