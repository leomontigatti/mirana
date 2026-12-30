import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";

import {
  appointmentCard,
  fillBooking,
  freeCell,
  openBooking,
  pickOption,
  selectMedicalService,
} from "./steps.test-support.ts";
import { visit } from "./visit.test-support.ts";
import { formatLocalDate } from "#/lib/dates.ts";
import { nextWeek, people, storageStateOf } from "./world.test-support.ts";

// The booking path as reception walks it: book from the calendar, have a second
// booking of the same start refused and book it at a time its day has left, and move an appointment a time off left
// outside working time. Each test keeps to its own weekday of next week.

test.use({ storageState: storageStateOf("receptionist") });

async function registerFromPicker(page: Page, firstName: string, lastName: string, phone: string) {
  // The search finds no one, and offers to create them.
  await page.getByRole("combobox", { name: "Paciente" }).fill(`${firstName} ${lastName}`);
  await page.getByRole("option", { name: "Crear uno nuevo" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill(firstName);
  await page.getByLabel("Apellido").fill(lastName);
  await page.getByLabel("Teléfono").fill(phone);
  await page.getByRole("button", { name: "Registrar paciente" }).click();
  // The booking comes back with them picked, and asks the next thing.
  await expect(page.getByRole("region", { name: "Paciente" })).toContainText(
    `${firstName} ${lastName}`,
  );
}

/** Books `patient` at `date` and `time` and waits for the calendar to show it. */
async function book(page: Page, date: string, time: string, patient: string) {
  await openBooking(page, date, time);
  await fillBooking(page, patient);
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();
  await expect(appointmentCard(page, time, patient)).toBeVisible();
}

async function pageAs(browser: Browser, role: "admin" | "receptionist") {
  const context = await browser.newContext({ storageState: storageStateOf(role) });
  return context.newPage();
}

test("books a new patient from the agenda and shows them on the calendar", async ({ page }) => {
  const date = nextWeek(1);
  await openBooking(page, date, "09:00");
  await registerFromPicker(page, "Bruno", "Agenda", "3514000201");
  await selectMedicalService(page);
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();

  await expect(page).toHaveURL(new RegExp(`/agenda\\?fecha=${date}`));
  await expect(appointmentCard(page, "09:00", "Bruno Agenda")).toBeVisible();
  // The start is taken: its cell no longer offers a booking.
  await expect(freeCell(page, date, "09:00")).toHaveCount(0);
});

test("refuses a second booking of the practitioner's same start, and offers the day's free times left", async ({
  page,
  browser,
}) => {
  // Two registrations and three bookings: near the usual limit on a machine with no trouble.
  test.setTimeout(60_000);
  const date = nextWeek(2);
  const first = "Carla Doble";
  const second = "Diego Doble";
  for (const [name, phone] of [
    [first, "3514000301"],
    [second, "3514000302"],
  ] as const) {
    await openBooking(page, date, "09:00");
    const [firstName, lastName] = name.split(" ") as [string, string];
    await registerFromPicker(page, firstName, lastName, phone);
    await visit(page, `/agenda?fecha=${date}`);
  }

  // Two receptionists open the same free start; the other one books it first.
  await openBooking(page, date, "09:00");
  await fillBooking(page, second);
  const other = await pageAs(browser, "receptionist");
  await book(other, date, "09:00", first);

  await page.getByRole("button", { name: "Dar turno", exact: true }).click();
  // The form stays and goes back to its time, with the problem on the start it asked for.
  const start = page.getByRole("group", { name: "Horario" });
  await expect(start).toHaveAttribute("aria-invalid", "true");
  await expect(start).toHaveAccessibleDescription(/\S/);
  await expect(start).toBeFocused();

  // Opened from a cell, it now asks the time: the free ones its week has left.
  await start.getByRole("button", { name: new RegExp(`${Number(date.slice(8))} `) }).click();
  await expect(start.getByRole("button", { name: "09:30" })).toBeVisible();
  await expect(start.getByRole("button", { name: "09:00" })).toHaveCount(0);
  await start.getByRole("button", { name: "09:30" }).click();
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();

  await expect(page).toHaveURL(new RegExp(`/agenda\\?fecha=${date}`));
  await expect(appointmentCard(page, "09:00", first)).toBeVisible();
  await expect(appointmentCard(page, "09:00", second)).toHaveCount(0);
  await expect(appointmentCard(page, "09:30", second)).toBeVisible();
  await other.context().close();
});

test("moves an appointment a time off left outside working time", async ({ page, browser }) => {
  const date = nextWeek(3);
  const moveTo = nextWeek(4);
  const patient = "Elena Licencia";
  await openBooking(page, date, "10:00");
  await registerFromPicker(page, "Elena", "Licencia", "3514000401");
  await selectMedicalService(page);
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();
  await expect(appointmentCard(page, "10:00", patient)).toBeVisible();

  // The admin adds a time off over the practitioner's whole day, telling nobody.
  const admin = await pageAs(browser, "admin");
  await visit(admin, "/licencias");
  await admin.getByRole("button", { name: "Nueva licencia" }).first().click();
  await pickOption(admin, "Profesional", people.practitioner.name);
  await admin.getByLabel("Desde").fill(formatLocalDate(date));
  await admin.getByLabel("Hasta (inclusive)").fill(formatLocalDate(date));
  await admin.getByRole("button", { name: "Crear licencia" }).click();
  // It asks first, counting the appointment it leaves outside working time.
  const question = admin.getByRole("group", { name: "¿Avisar a los pacientes por WhatsApp?" });
  await expect(question).toContainText("deja 1 turno fuera de horario");
  await question.getByRole("button", { name: "Guardar sin avisar" }).click();
  await expect(admin.getByRole("dialog")).toHaveCount(0);
  await admin.context().close();

  await visit(page, "/a-reprogramar");
  const listed = page.getByRole("listitem").filter({ hasText: patient });
  await expect(listed).toBeVisible();
  await listed.getByRole("button", { name: "Reprogramar" }).click();

  // The appointment's own week opens; the day to move it to has free times.
  const dialog = page.getByRole("dialog", { name: "Reprogramar turno" });
  const start = dialog.getByRole("group", { name: "Horario" });
  await start.getByRole("button", { name: new RegExp(`${Number(moveTo.slice(8))} `) }).click();
  await start.getByRole("button", { name: "10:00" }).click();
  await dialog.getByRole("button", { name: "Reprogramar" }).click();
  await expect(dialog).toHaveCount(0);
  // Its row is gone, maybe the last one: the focus stays on the page.
  await expect(page.locator(":focus")).toBeVisible();

  await expect(page.getByRole("listitem").filter({ hasText: patient })).toHaveCount(0);
  await visit(page, `/agenda?fecha=${moveTo}`);
  await expect(appointmentCard(page, "10:00", patient)).toBeVisible();
  await expect(freeCell(page, moveTo, "10:00")).toHaveCount(0);
});

test("a press where the warning's confirmation was, once it is discarded, books nothing", async ({
  page,
}) => {
  const date = nextWeek(1);
  const patient = "Fabio Cerrado";
  await openBooking(page, date, "14:00");
  await registerFromPicker(page, "Fabio", "Cerrado", "3514000501");
  await selectMedicalService(page);
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();
  await expect(appointmentCard(page, "14:00", patient)).toBeVisible();

  await openBooking(page, date, "15:00");
  await fillBooking(page, patient);
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();
  const confirm = page.getByRole("button", { name: "Dar turno igual" });
  await expect(confirm).toBeVisible();
  const box = (await confirm.boundingBox())!;
  // The closing animation, long enough to press the button in it.
  await page.addStyleTag({
    content: "[role=dialog] { transition-duration: 2s !important; }",
  });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Descartar" }).click();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  // The press may reach the calendar behind and start another booking: it books nothing.
  await expect(confirm).toHaveCount(0);

  await visit(page, `/agenda?fecha=${date}`);
  await expect(appointmentCard(page, "14:00", patient)).toBeVisible();
  await expect(freeCell(page, date, "15:00")).toBeVisible();
});

test("an opening that cannot read the practitioners says so, and never shows the last one's booking", async ({
  page,
}) => {
  const date = nextWeek(1);
  await openBooking(page, date, "11:00");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.route("**/_serverFn/**", (route) => route.abort());
  await freeCell(page, date, "11:00").click();
  await expect(page.getByText("No pudimos completar la acción.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Paciente" })).toHaveCount(0);
});
