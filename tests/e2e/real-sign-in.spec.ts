import { expect, test } from "@playwright/test";

import { e2e } from "./environment.ts";
import { visit, waitForHydration } from "./steps.test-support.ts";

// The one spec on Better Auth (`playwright.config.ts`, project
// `real-sign-in`): an organization created through the setup endpoint, as the
// setup script creates one, whose first admin signs in on `/ingresar` with the
// starting password, is held on `/cambiar-contrasena` until replacing it, and
// signs out. Every other spec signs in through the dev sign-in.

const organization = "Consultorio Ingreso Real";

test("a new admin signs in, replaces the starting password and signs out", async ({
  page,
  request,
}) => {
  const run = crypto.randomUUID().slice(0, 8);
  const admin = {
    name: "Ana Ingreso",
    email: `ana.${run}@ingreso.example.com`,
    // Made up per run, so no known breach holds them (Have I Been Pwned).
    startingPassword: `Inicio-${run}-Qz7!`,
    newPassword: `Propia-${run}-Wx4#`,
  };
  const setUp = await request.post(`${e2e.real.origin}/api/setup`, {
    headers: { authorization: `Bearer ${e2e.real.setupSecret}` },
    data: {
      organizationName: `${organization} ${run}`,
      office: { name: "Sede", address: "Calle 1" },
      adminName: admin.name,
      adminEmail: admin.email,
      password: admin.startingPassword,
    },
  });
  expect(setUp.status()).toBe(201);

  await visit(page, "/ingresar");
  await page.getByLabel("Correo electrónico").fill(admin.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(admin.startingPassword);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/cambiar-contrasena/);
  await waitForHydration(page);

  await page.getByLabel("Contraseña actual").fill(admin.startingPassword);
  await page.getByLabel("Contraseña nueva", { exact: true }).fill(admin.newPassword);
  await page.getByLabel("Repetí la contraseña nueva").fill(admin.newPassword);
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page).not.toHaveURL(/\/cambiar-contrasena|\/ingresar/);

  // Signing in loaded the app afresh (src/lib/session-change.ts).
  await waitForHydration(page);
  await page.getByRole("button", { name: `${organization} ${run}`, exact: true }).click();
  await expect(page.getByRole("menu").getByText(admin.name, { exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/ingresar/);

  // The session ended on the server: the app sends the browser back to sign in.
  await visit(page, "/");
  await expect(page).toHaveURL(/\/ingresar/);
});
