// @vitest-environment jsdom
import "#/test-support/jsdom.ts";

import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { getRouter } from "#/router.tsx";
import { componentsSeen, unnamedControls } from "#/test-support/unnamed-controls.ts";

// The sign-in, the password page and the frame around every screen, cut from the server: the
// tests say what each call answers.

const account = vi.hoisted(() => ({ getViewer: vi.fn(), changePassword: vi.fn() }));
const counts = vi.hoisted(() => ({ toReschedule: vi.fn(), unread: vi.fn() }));
const signIn = vi.hoisted(() => ({
  signInAsDevMember: vi.fn(),
  getSignInConfig: vi.fn(),
  getSignIn: vi.fn(),
}));
vi.mock("#/server/account.functions.ts", () => account);
vi.mock("#/server/appointments.functions.ts", () => ({
  getToRescheduleCount: counts.toReschedule,
}));
vi.mock("#/server/inbox.functions.ts", () => ({
  getUnreadConversationCount: () => Promise.resolve({ ok: true, count: 1 }),
}));
vi.mock("#/server/notifications.functions.ts", () => ({
  getUnreadNotificationCount: counts.unread,
  markNotificationRead: vi.fn(),
  markNotificationUnread: vi.fn(),
}));
vi.mock("#/server/sign-in.functions.ts", () => signIn);
vi.mock("#/server/with-organization.ts", () => ({}));
vi.mock("#/server/channel-delivery.ts", () => ({}));
vi.mock("#/styles.css?url", () => ({ default: undefined }));

const viewer = {
  userId: "user-1",
  name: "Ana Prueba",
  email: "ana@prueba.example.com",
  roles: ["admin"],
  organizationId: "organization-1",
  organizationName: "Consultorios Prueba",
  mustChangePassword: false,
};

beforeEach(() => {
  vi.resetAllMocks();
  account.getViewer.mockResolvedValue({ ok: true, viewer, whatsappOn: true });
  signIn.getSignInConfig.mockResolvedValue({ mode: "dev" });
  signIn.getSignIn.mockResolvedValue({
    mode: "dev",
    members: [{ userId: "user-1", name: "Ana Prueba", roles: ["admin"] }],
  });
  counts.toReschedule.mockResolvedValue({ ok: true, count: 3 });
  counts.unread.mockResolvedValue({ ok: true, count: 2 });
});

async function open(path: string) {
  const router = getRouter(createMemoryHistory({ initialEntries: [path] }));
  render(<RouterProvider router={router} />, { container: document });
  await screen.findByRole("heading", { level: 1 });
  return router;
}

const press = (name: string) =>
  fireEvent.click(within(screen.getByRole("main")).getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });

/** What is said under a field, by the ids it is described by. */
const under = (label: string) =>
  (screen.getByLabelText(label).getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.querySelector(`[id="${id}"]`)?.textContent ?? "")
    .join(" ");

describe("signing in", () => {
  it("says which box is empty under it, and sends nothing", async () => {
    account.getViewer.mockResolvedValue({ ok: false, reason: "unauthenticated" });
    signIn.getSignInConfig.mockResolvedValue({ mode: "betterAuth" });
    signIn.getSignIn.mockResolvedValue({ mode: "betterAuth" });
    const post = vi.spyOn(globalThis, "fetch");
    await open("/ingresar");
    type("Contraseña", "una-clave-larga");
    press("Ingresar");

    await waitFor(() =>
      expect(under("Correo electrónico")).toContain("Este campo es obligatorio."),
    );
    expect(under("Contraseña")).not.toContain("obligatorio");
    expect(post).not.toHaveBeenCalled();
  });
});

describe("changing one's password", () => {
  it("says what is wrong under its own field, and sends nothing", async () => {
    await open("/cambiar-contrasena");
    type("Contraseña actual", "la-de-antes");
    type("Contraseña nueva", "corta");
    type("Repetí la contraseña nueva", "otra");
    press("Cambiar contraseña");

    await waitFor(() => expect(under("Contraseña nueva")).toContain("Es muy corta."));
    expect(under("Repetí la contraseña nueva")).toContain("Las contraseñas no coinciden.");
    type("Contraseña nueva", "contraseña-larga");
    press("Cambiar contraseña");
    await waitFor(() => expect(under("Contraseña nueva")).toContain("Tiene tildes"));
    expect(account.changePassword).not.toHaveBeenCalled();
  });

  it("puts the server's refusal under the field it is about, and says over them all that a call failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await open("/cambiar-contrasena");
    type("Contraseña actual", "la-de-antes");
    type("Contraseña nueva", "una-clave-larga");
    type("Repetí la contraseña nueva", "una-clave-larga");
    account.changePassword.mockResolvedValueOnce({ ok: false, reason: "wrongPassword" });
    press("Cambiar contraseña");
    await waitFor(() =>
      expect(under("Contraseña actual")).toContain("No es la contraseña actual."),
    );

    account.changePassword.mockRejectedValueOnce(new Error("down"));
    press("Cambiar contraseña");
    expect(await screen.findByText("No se guardó")).toBeTruthy();
    expect(screen.getByLabelText("Contraseña nueva")).toHaveProperty("value", "una-clave-larga");
  });

  it("holds whoever still has the starting password on its page", async () => {
    account.getViewer.mockResolvedValue({
      ok: true,
      viewer: { ...viewer, mustChangePassword: true },
      whatsappOn: true,
    });
    const router = await open("/no-existe");

    expect(router.state.location.pathname).toBe("/cambiar-contrasena");
    expect(screen.getByText("Elegí tu contraseña")).toBeTruthy();
  });
});

describe("the frame", () => {
  it("offers to try again when the app's own first call failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signIn.getSignInConfig.mockRejectedValueOnce(new Error("down"));
    await open("/cambiar-contrasena");
    expect(screen.getByText("No pudimos cargar esta página")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Probar de nuevo" }));
    expect(await screen.findByLabelText("Contraseña actual")).toBeTruthy();
  });

  it("says beside the organization how many notifications are unread, and lists the account's pages", async () => {
    await open("/cambiar-contrasena");
    fireEvent.click(screen.getByRole("button", { name: /^Consultorios Prueba.*2 sin leer/ }));

    const items = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(items).toEqual(["Notificaciones2", "Cambiar contraseña", "Cerrar sesión"]);
  });

  it("shows no notifications while the deployment has WhatsApp off", async () => {
    account.getViewer.mockResolvedValue({ ok: true, viewer, whatsappOn: false });
    await open("/cambiar-contrasena");
    fireEvent.click(screen.getByRole("button", { name: "Consultorios Prueba" }));

    await screen.findByRole("menuitem", { name: "Cambiar contraseña" });
    expect(screen.queryByRole("menuitem", { name: /Notificaciones/ })).toBeNull();
  });
});

const agent = createAgent();

// Every control has a name, or a screen reader cannot tell it. A screen that moves to the shared
// components adds itself here.
describe("every control has a name", () => {
  const signedOut = { ok: false, reason: "unauthenticated" };
  it.each([
    { path: "/ingresar", answer: signedOut, shows: ["Miembro", "Ingresar"] },
    { path: "/cambiar-contrasena", answer: undefined, shows: ["Contraseña actual", "Agenda"] },
    { path: "/no-existe", answer: undefined, shows: ["Ir al inicio", "Pacientes"] },
  ])("on $path", async ({ path, answer, shows }) => {
    if (answer) {
      account.getViewer.mockResolvedValue(answer);
    }
    const router = await open(path);

    expect(router.state.location.pathname).toBe(path);
    expect(componentsSeen(agent).map((entry) => entry.label)).toEqual(
      expect.arrayContaining(shows),
    );
    expect(await unnamedControls(agent)).toEqual([]);
  });
});
