import { expect, test } from "@playwright/test";

import { pageAs } from "./steps.test-support.ts";
import { visit } from "./visit.test-support.ts";
import { people, storageStateOf } from "./world.test-support.ts";

// A patient's page follows its editors list (docs/adr/0016-live-updates-by-signal.md):
// the practitioner has the page of a patient they registered open, the admin
// takes them off its editors, and their page drops to the patient's name and
// document with no navigation.

test.use({ storageState: storageStateOf("practitioner") });

test("a practitioner the admin removes from a patient's editors sees their open page drop to the patient's identity", async ({
  page,
  browser,
}) => {
  await visit(page, "/pacientes");
  await page.getByRole("button", { name: "Nuevo paciente" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Vivo");
  await page.getByLabel("Apellido").fill("Quitado");
  await page.getByLabel("Teléfono").fill("3514000181");
  await page.getByRole("button", { name: "Registrar paciente" }).click();
  const edit = page.getByRole("button", { name: "Editar" });
  await expect(edit).toBeVisible();

  const admin = await pageAs(browser, "admin");
  await visit(admin, new URL(page.url()).pathname);
  await admin.getByRole("button", { name: new RegExp(people.practitioner.name) }).click();
  await admin.getByRole("alertdialog").getByRole("button", { name: "Quitar" }).click();
  await expect(admin.getByText("No tiene editores.")).toBeVisible();
  await admin.context().close();

  await expect(edit).toHaveCount(0);
  await expect(page.getByText("No tiene editores.")).toBeVisible();
});
