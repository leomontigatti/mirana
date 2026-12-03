import { expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";

import { fillBooking, openBooking, pickOption } from "./steps.test-support.ts";
import { formatLocalDate } from "#/lib/dates.ts";
import {
  fullName,
  nextWeek,
  people,
  seededPatients,
  storageStateOf,
} from "./world.test-support.ts";

// The shell's counts update by themselves (docs/adr/0016-live-updates-by-signal.md): the
// admin saves a time off that leaves reception's appointment outside working
// time, and the count in reception's menu, which stays on its page, moves with no
// navigation. Other specs move the same count, so it is compared with what a
// page loaded afterwards shows, not with a number.

test.use({ storageState: storageStateOf("receptionist") });

async function pageAs(browser: Browser, role: "admin" | "receptionist") {
  const context = await browser.newContext({ storageState: storageStateOf(role) });
  return context.newPage();
}

test("a time off the admin saves changes the count of appointments to reschedule in reception's menu", async ({
  page,
  browser,
}) => {
  const date = nextWeek(7);
  await openBooking(page, date, "09:00");
  await fillBooking(page, fullName(seededPatients[0]));
  await page.getByRole("button", { name: "Dar turno" }).click();
  await expect(page).toHaveURL(new RegExp(`/agenda\\?fecha=${date}`));

  const menuItem = (target: typeof page) =>
    target
      .getByRole("listitem")
      .filter({ has: target.getByRole("link", { name: "A reprogramar" }) });
  const countBefore = (await menuItem(page).textContent()) ?? "";

  const admin = await pageAs(browser, "admin");
  await admin.goto("/licencias/nueva");
  await pickOption(admin, "Profesional", people.practitioner.name);
  await admin.getByLabel("Desde").fill(formatLocalDate(date));
  await admin.getByLabel("Hasta (inclusive)").fill(formatLocalDate(date));
  await admin.getByRole("button", { name: "Crear licencia" }).click();
  await admin.getByRole("alertdialog").getByRole("button", { name: "Guardar sin avisar" }).click();
  await expect(admin).toHaveURL(/\/licencias$/);
  await admin.context().close();

  const fresh = await pageAs(browser, "receptionist");
  await fresh.goto("/agenda");
  const countAfter = (await menuItem(fresh).textContent()) ?? "";
  await fresh.context().close();

  expect(countAfter).not.toBe(countBefore);
  await expect(menuItem(page)).toHaveText(countAfter);
});
