import { expect, test } from "@playwright/test";

import { expectSignedInAs, pickOption } from "./steps.test-support.ts";
import { visit } from "./visit.test-support.ts";
import { fullName, people, roles, seededPatients, storageStateOf } from "./world.test-support.ts";

// The app serves, each role is signed in and reaches the agenda, and what only
// an admin may do stays out of another member's reach.

for (const role of roles) {
  test.describe(`as the ${role}`, () => {
    test.use({ storageState: storageStateOf(role) });

    test("opens on the agenda", async ({ page }) => {
      await visit(page, "/");
      await expect(page).toHaveURL(/\/agenda/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Agenda", exact: true }),
      ).toBeVisible();
      await expectSignedInAs(page, people[role].name);
    });
  });
}

const [patient] = seededPatients;
const patientName = fullName(patient);

test.describe("as the admin", () => {
  test.use({ storageState: storageStateOf("admin") });

  test("reaches the staff and a patient's deactivation", async ({ page }) => {
    await visit(page, "/pacientes");
    await expect(page.getByRole("link", { name: "Personal" })).toBeVisible();
    await page.getByRole("link", { name: patientName }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: patientName, exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Acciones" }).click();
    await expect(page.getByRole("menuitem", { name: "Archivar" })).toBeVisible();
  });
});

test.describe("as the practitioner who edits the patient", () => {
  test.use({ storageState: storageStateOf("practitioner") });

  test("sees no admin controls", async ({ page }) => {
    await visit(page, "/pacientes");
    await page.getByRole("link", { name: patientName }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: patientName, exact: true }),
    ).toBeVisible();
    // The seed makes the practitioner every patient's editor, who edits them;
    // the deactivation, in `Acciones` for an admin (the test above), is absent
    // here.
    await expect(page.getByRole("button", { name: "Editar" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Agregar responsable" })).toBeVisible();
    await page.getByRole("button", { name: "Acciones" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Dejar de enviar por WhatsApp" }),
    ).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Archivar" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Personal" })).toHaveCount(0);
  });
});

test.describe("as the receptionist", () => {
  test.use({ storageState: storageStateOf("receptionist") });

  test("registers a patient and finds them from the search box", async ({ page }) => {
    const firstName = "Paula";
    const lastName = "Smoke";
    await visit(page, "/pacientes");
    await page.getByRole("button", { name: "Nuevo paciente" }).click();
    await page.getByLabel("Nombre", { exact: true }).fill(firstName);
    await page.getByLabel("Apellido").fill(lastName);
    await page.getByLabel("Teléfono").fill("3514000100");
    await page.getByRole("button", { name: "Registrar paciente" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: `${firstName} ${lastName}`, exact: true }),
    ).toBeVisible();

    await visit(page, "/pacientes");
    await page.getByRole("textbox", { name: "Buscar paciente" }).fill("paula smo");
    const found = page.getByRole("link", { name: `${firstName} ${lastName}` });
    await expect(found).toBeVisible();
    await expect(page.getByRole("link", { name: patientName })).toHaveCount(0);
    await found.click();
    await expect(
      page.getByRole("heading", { level: 1, name: `${firstName} ${lastName}`, exact: true }),
    ).toBeVisible();
  });
});

test.describe("signed out", () => {
  test("signs in on the page asked for", async ({ page }) => {
    await visit(page, "/pacientes?archivados=true");
    await expect(page).toHaveURL(/\/ingresar\?volver=/);
    await pickOption(page, "Miembro", new RegExp(`^${people.receptionist.name} \\(`));
    await page.getByRole("button", { name: "Ingresar" }).click();

    await expect(page).toHaveURL(/\/pacientes\?archivados=true$/);
  });

  test("signs in on this app's start when the page asked for is another site", async ({
    page,
    baseURL,
  }) => {
    // The URL parser drops the tab: `/\t/evil.example` would be https://evil.example/.
    await visit(page, "/ingresar?volver=%2F%09%2Fevil.example");
    await pickOption(page, "Miembro", new RegExp(`^${people.receptionist.name} \\(`));
    await page.getByRole("button", { name: "Ingresar" }).click();

    await expect(page).toHaveURL(new RegExp(`^${baseURL}/agenda`));
  });
});
