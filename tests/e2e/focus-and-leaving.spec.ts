import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  appointmentCard,
  fillBooking,
  holdServerFunctions,
  openBooking,
  pickOption,
  selectMedicalService,
} from "./steps.test-support.ts";
import { visit } from "./visit.test-support.ts";
import {
  fullName,
  nextWeek,
  people,
  seededPatients,
  storageStateOf,
} from "./world.test-support.ts";

// Where focus goes when a filter is added or removed, when a control hands
// over to the box it works on and when a form refuses what was sent, and the
// question before leaving a form with unsaved changes: what a keyboard user
// follows, and what keeps an edit from being lost.

test.use({ storageState: storageStateOf("admin") });

const patient = seededPatients.at(-1)!;

async function openAgenda(page: Page) {
  await visit(page, "/agenda");
  await expect(page.getByRole("heading", { level: 1, name: "Agenda", exact: true })).toBeVisible();
}

const filterButton = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

/** Applies the first value of the filter `label`, from its own button's popover. */
async function applyFirst(page: Page, label: string) {
  await filterButton(page, `Filtrar por ${label}`).click();
  const first = page.getByRole("dialog").getByRole("option").first();
  await expect(first).toBeFocused();
  await first.click();
  await expect(filterButton(page, new RegExp(`^Filtrar por ${label}: `))).toBeFocused();
}

test.describe("the filter bar", () => {
  test("focuses a short list's first value, and the filter's button once it is cleared", async ({
    page,
  }) => {
    await openAgenda(page);
    await applyFirst(page, "Profesional");
    await filterButton(page, /^Filtrar por Profesional: /).click();
    await page.getByRole("dialog").getByRole("button", { name: "Limpiar filtro" }).click();
    await expect(filterButton(page, /^Filtrar por Profesional: /)).toHaveCount(0);
    await expect(filterButton(page, /^Filtrar por Profesional$/)).toBeFocused();
  });

  test("clears one filter and keeps the others applied", async ({ page }) => {
    await openAgenda(page);
    await applyFirst(page, "Profesional");
    await applyFirst(page, "Prestación");
    await filterButton(page, /^Filtrar por Prestación: /).click();
    await page.getByRole("dialog").getByRole("button", { name: "Limpiar filtro" }).click();
    await expect(filterButton(page, /^Filtrar por Prestación$/)).toBeFocused();
    await expect(filterButton(page, /^Filtrar por Profesional: /)).toBeVisible();
  });
});

test("clearing a list's search puts focus back in its box", async ({ page }) => {
  await visit(page, "/pacientes");
  const search = page.getByRole("textbox", { name: "Buscar paciente" });
  await search.fill(patient.lastName);
  await page.getByRole("button", { name: "Borrar búsqueda" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
});

test("picking a phone's country moves focus to its number", async ({ page }) => {
  await openEdit(page);
  await page.getByRole("combobox", { name: /^País: / }).click();
  await page.getByRole("option", { name: "Otro" }).click();
  await expect(page.getByRole("textbox", { name: /^Teléfono/ })).toBeFocused();
});

test("a variable's chip leaves focus in the template's text", async ({ page }) => {
  await visit(page, "/whatsapp/plantillas/nueva");
  const text = page.getByRole("textbox", { name: "Texto" });
  await expect(text).toBeEditable();
  await page.getByRole("group", { name: "Insertar variable" }).getByRole("button").first().click();
  await expect(text).not.toHaveValue("");
  await expect(text).toBeFocused();
});

const toneRules = "/whatsapp/configuracion/reglas";

async function openEdit(page: Page) {
  await visit(page, toneRules);
  await expect(page.getByLabel("Tono")).toBeEditable();
}

test.describe("a form page", () => {
  test("offers to discard only while something differs, and asks before leaving", async ({
    page,
  }) => {
    await openEdit(page);
    const tone = page.getByLabel("Tono");
    const discard = page.getByRole("button", { name: "Descartar cambios" });
    const saved = await tone.inputValue();
    await expect(discard).toHaveCount(0);

    await tone.fill(`${saved} 2`);
    await expect(discard).toBeVisible();
    await tone.fill(saved);
    await expect(discard).toHaveCount(0);

    await tone.fill(`${saved} 3`);
    await page
      .getByRole("navigation", { name: "Menú principal" })
      .getByRole("link", { name: "Consultorios" })
      .click();
    const question = page.getByRole("alertdialog");
    await question.getByRole("button", { name: "Seguir editando" }).click();
    await expect(tone).toHaveValue(`${saved} 3`);
    await expect(page).toHaveURL(new RegExp(`${toneRules}$`));
  });

  test("in a narrow window, asks over the page once its menu is gone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openEdit(page);
    const tone = page.getByLabel("Tono");
    const typed = `${await tone.inputValue()} 4`;
    await tone.fill(typed);
    await page.keyboard.press("Control+b");
    const menu = page.getByRole("dialog", { name: "Menú" });
    await menu.getByRole("link", { name: "Agenda" }).click();
    await expect(menu).toHaveCount(0);
    await page.getByRole("alertdialog").getByRole("button", { name: "Seguir editando" }).click();
    await expect(tone).toHaveValue(typed);
  });

  test("focuses the refused field", async ({ page }) => {
    await openEdit(page);
    const tone = page.getByLabel("Tono");
    await tone.fill("a".repeat(301));
    await page.getByLabel("Teléfono para urgencias").focus();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(tone).toBeFocused();
  });
});

test("a closure's dialog asks in its place before deleting it or losing what was typed, and goes back to it", async ({
  page,
}) => {
  await visit(page, "/cierres");
  await page.getByRole("button", { name: "Nuevo cierre" }).first().click();
  const creating = page.getByRole("dialog", { name: "Nuevo cierre" });
  // Both dates are missing: the first one takes the focus.
  await creating.getByRole("button", { name: "Crear cierre" }).click();
  await expect(creating.getByLabel("Desde", { exact: true })).toBeFocused();
  for (const date of ["Desde", "Hasta (inclusive)"]) {
    await creating.getByLabel(date, { exact: true }).fill("02/01/2031");
  }
  await creating.getByRole("button", { name: "Crear cierre" }).click();
  await expect(creating).toHaveCount(0);

  const row = page.getByRole("button", { name: "02/01/2031" });
  await row.click();
  const dialog = page.getByRole("dialog");
  const until = dialog.getByLabel("Hasta (inclusive)", { exact: true });
  await until.fill("03/01/2031");
  const remove = dialog.getByRole("button", { name: "Eliminar" });
  await remove.click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(until).toHaveValue("03/01/2031");
  await expect(remove).toBeFocused();

  await page.keyboard.press("Escape");
  await dialog.getByRole("button", { name: "Seguir editando" }).click();
  await expect(until).toHaveValue("03/01/2031");
  await remove.click();
  await dialog.getByRole("button", { name: "Eliminar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
});

test("the password's page focuses the first refused box", async ({ page }) => {
  await visit(page, "/cambiar-contrasena");
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page.getByLabel("Contraseña actual")).toBeFocused();
});

test("a patient's edit focuses the refused field, and closing it drops what was typed and gives focus back", async ({
  page,
}) => {
  await visit(page, "/pacientes");
  await page.getByRole("link", { name: fullName(patient) }).click();
  const edit = page.getByRole("button", { name: "Editar" });
  await edit.click();
  const dialog = page.getByRole("dialog", { name: "Editar datos" });
  await dialog.getByLabel("Nombre", { exact: true }).fill("");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog.getByLabel("Nombre", { exact: true })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await dialog.getByRole("button", { name: "Descartar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  // What was typed went with the dialog.
  await edit.click();
  await expect(dialog.getByLabel("Nombre", { exact: true })).toHaveValue(patient.firstName);
});

test("the question about a possible duplicate gives the form back as it was, and its focus", async ({
  page,
}) => {
  await visit(page, "/pacientes");
  await page.getByRole("button", { name: "Nuevo paciente" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Otra");
  await dialog.getByLabel("Apellido").fill("Persona");
  await dialog.getByLabel("Teléfono").fill(patient.phone.number);
  await pickOption(page, "Editor", people.practitioner.name);
  const register = dialog.getByRole("button", { name: "Registrar paciente" });
  await register.click();
  const cancel = dialog
    .getByRole("group", { name: "¿Ya está registrado?" })
    .getByRole("button", { name: "Cancelar" });
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(register).toBeFocused();
  await expect(dialog.getByLabel("Apellido")).toHaveValue("Persona");
});

test("a small record's dialog gives focus back to what opened it, or to its card's button once that is gone", async ({
  page,
}) => {
  await visit(page, "/pacientes");
  await page.getByRole("button", { name: "Nuevo paciente" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Foco");
  await page.getByLabel("Apellido").fill("Devuelto");
  await page.getByLabel("Teléfono").fill("3514000177");
  await pickOption(page, "Editor", people.practitioner.name);
  await page.getByRole("button", { name: "Registrar paciente" }).click();

  const add = page.getByRole("button", { name: "Agregar responsable" });
  await add.click();
  const adding = page.getByRole("dialog", { name: "Agregar responsable" });
  await adding.getByLabel("Nombre", { exact: true }).fill("Responsable Foco");
  await adding.getByLabel("Teléfono").fill("3514000178");
  await adding.getByRole("checkbox", { name: "Recibe los mensajes" }).click();
  await adding.getByRole("button", { name: "Agregar responsable" }).click();
  await expect(adding).toHaveCount(0);
  await expect(add).toBeFocused();

  const row = page.getByRole("button", { name: /Responsable Foco/ });
  await row.click();
  const editing = page.getByRole("dialog");
  const messages = editing.getByRole("checkbox", { name: "Recibe los mensajes" });
  await expect(messages).toBeChecked();
  await messages.click();
  await editing.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(editing).toHaveCount(0);
  await expect(row).toBeFocused();

  // Removed, its row cannot take the focus back.
  await row.click();
  await expect(messages).not.toBeChecked();
  await editing.getByRole("button", { name: "Quitar" }).click();
  await editing.getByRole("button", { name: "Quitar" }).click();
  await expect(editing).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expect(add).toBeFocused();
});

test("the editors' dialogs give focus back to what opened them, or to the card's button once the row is gone", async ({
  page,
}) => {
  await visit(page, "/pacientes");
  await page.getByRole("button", { name: "Nuevo paciente" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Editor");
  await page.getByLabel("Apellido").fill("Enfocado");
  await page.getByLabel("Teléfono").fill("3514000180");
  await pickOption(page, "Editor", people.practitioner.name);
  await page.getByRole("button", { name: "Registrar paciente" }).click();

  const add = page.getByRole("button", { name: "Agregar editor" });
  await add.click();
  const adding = page.getByRole("dialog", { name: "Agregar editor" });
  await adding.getByRole("button", { name: "Cancelar" }).click();
  await expect(adding).toHaveCount(0);
  await expect(add).toBeFocused();

  const row = page.getByRole("button", { name: new RegExp(people.practitioner.name) });
  await row.click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: "Cancelar" }).click();
  await expect(question).toHaveCount(0);
  await expect(row).toBeFocused();

  // Removed, their row cannot take the focus back.
  await row.click();
  await question.getByRole("button", { name: "Quitar" }).click();
  await expect(row).toHaveCount(0);
  await expect(add).toBeFocused();
});

test("the booking's quick registration focuses the first refused field", async ({ page }) => {
  await openBooking(page, nextWeek(4), "11:30");
  const patientBox = page.getByRole("combobox", { name: "Paciente" });
  await patientBox.fill("Nadie Todavía");
  await page.getByRole("option", { name: "Crear uno nuevo" }).click();
  // The name comes from what was typed.
  await expect(page.getByLabel("Apellido")).toHaveValue("Todavía");
  await page.getByRole("button", { name: "Registrar paciente" }).click();
  await expect(page.getByLabel("Teléfono")).toBeFocused();
});

test("the quick registration takes the booking's place and its focus, and registering goes on to the next step", async ({
  page,
}) => {
  await openBooking(page, nextWeek(4), "11:30");
  const dialogs = page.locator("[role=dialog]");
  await page.getByRole("combobox", { name: "Paciente" }).fill("Nadie Cubierto");
  await page.getByRole("option", { name: "Crear uno nuevo" }).click();
  const firstName = page.getByLabel("Nombre", { exact: true });
  await expect(firstName).toBeVisible();
  await expect(dialogs).toHaveCount(1);
  await expect(firstName).toBeFocused();

  await firstName.fill("Nadie");
  await page.getByLabel("Apellido").fill("Cubierto");
  await page.getByLabel("Teléfono").fill("3514000179");
  await pickOption(page, "Editor", people.practitioner.name);
  await page.getByRole("button", { name: "Registrar paciente" }).click();
  await expect(firstName).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Prestación" })).toBeFocused();
});

test("each step a clicked cell's booking asks takes focus as it opens", async ({ page }) => {
  await openBooking(page, nextWeek(6), "11:00");
  await expect(page.getByRole("combobox", { name: "Paciente" })).toBeFocused();
  await page.getByRole("combobox", { name: "Paciente" }).fill(fullName(patient));
  await page.getByRole("option", { name: fullName(patient) }).click();
  await expect(page.getByRole("combobox", { name: "Prestación" })).toBeFocused();
  await selectMedicalService(page);
  await expect(page.getByLabel("Nota de recepción")).toBeFocused();
  await page.getByRole("button", { name: "Editar Prestación" }).click();
  await expect(page.getByRole("combobox", { name: "Prestación" })).toBeFocused();
});

test("discarding a new patient gives the booking back, with the focus in its patient", async ({
  page,
}) => {
  await openBooking(page, nextWeek(4), "11:30");
  const patientBox = page.getByRole("combobox", { name: "Paciente" });
  await patientBox.fill("Nadie Descartado");
  await page.getByRole("option", { name: "Crear uno nuevo" }).click();
  await page.getByLabel("Teléfono").fill("3514000181");
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("button", { name: "Descartar" }).click();
  await expect(patientBox).toBeFocused();
});

test("an appointment stays open while its status saves, and cancelling the next one leaves the focus on the patient's page", async ({
  page,
}) => {
  const date = nextWeek(6);
  await openBooking(page, date, "16:00");
  await page.getByRole("combobox", { name: "Paciente" }).fill("Turno Enfocado");
  await page.getByRole("option", { name: "Crear uno nuevo" }).click();
  await page.getByLabel("Teléfono").fill("3514000182");
  await pickOption(page, "Editor", people.practitioner.name);
  await page.getByRole("button", { name: "Registrar paciente" }).click();
  await selectMedicalService(page);
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();
  await appointmentCard(page, "16:00", "Turno Enfocado").click();

  const dialog = page.getByRole("dialog", { name: "Turno Enfocado" });
  await holdServerFunctions(page, 1000);
  await dialog.getByRole("button", { name: "Confirmar" }).click();
  const close = dialog.getByRole("button", { name: "Cerrar" });
  await expect(close).toBeDisabled();
  await page.keyboard.press("Escape");
  // Past the time a closing dialog takes to go, and before the save ends.
  await page.waitForTimeout(400);
  await expect(close).toBeDisabled();
  await expect(dialog).toHaveCount(0);
  await page.unroute("**/_serverFn/**");

  await appointmentCard(page, "16:00", "Turno Enfocado").click();
  await dialog.getByRole("link", { name: "Ver paciente" }).click();
  // The appointment's dialog has a `Cancelar turno` too: past it first.
  await expect(page).toHaveURL(/\/pacientes\//);
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Cancelar turno" }).click();
  const cancelling = page.getByRole("dialog", { name: "Cancelar turno" });
  await cancelling.getByRole("button", { name: "Cancelar turno" }).click();
  await expect(cancelling).toHaveCount(0);
  await expect(page.getByText("No tiene turnos próximos.")).toBeVisible();
  await expect(page.locator(":focus")).toBeVisible();
});

test("the assistant's sandbox focuses a refused message", async ({ page }) => {
  // The sandbox starts from an upcoming appointment: this spec books its own, on
  // a day no other spec books or puts a time off on.
  await openBooking(page, nextWeek(6), "12:00");
  await fillBooking(page, fullName(patient));
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();
  await expect(appointmentCard(page, "12:00", fullName(patient))).toBeVisible();

  await visit(page, "/whatsapp/configuracion/prueba");
  await page.getByRole("button", { name: "Empezar" }).click();
  const message = page.getByLabel("Mensaje del paciente");
  await expect(message).toBeVisible();
  await page.getByRole("button", { name: "Enviar como el paciente" }).click();
  await expect(message).toBeFocused();
});
