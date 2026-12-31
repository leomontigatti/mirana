import { expect, test } from "@playwright/test";

import { fillBooking, openBooking, pageAs, pickOption } from "./steps.test-support.ts";
import { visit } from "./visit.test-support.ts";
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

test("a time off the admin saves changes the count of appointments to reschedule in reception's menu", async ({
  page,
  browser,
}) => {
  const date = nextWeek(7);
  await openBooking(page, date, "09:00");
  await fillBooking(page, fullName(seededPatients[0]));
  await page.getByRole("button", { name: "Dar turno", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/agenda\\?fecha=${date}`));

  const menuItem = (target: typeof page) =>
    target
      .getByRole("listitem")
      .filter({ has: target.getByRole("link", { name: "A reprogramar" }) });
  const countBefore = (await menuItem(page).textContent()) ?? "";

  const admin = await pageAs(browser, "admin");
  await visit(admin, "/licencias");
  await admin.getByRole("button", { name: "Nueva licencia" }).first().click();
  await pickOption(admin, "Profesional", people.practitioner.name);
  await admin.getByLabel("Desde").fill(formatLocalDate(date));
  await admin.getByLabel("Hasta (inclusive)").fill(formatLocalDate(date));
  await admin.getByRole("button", { name: "Crear licencia" }).click();
  await admin.getByRole("button", { name: "Guardar sin avisar" }).click();
  await expect(admin.getByRole("dialog")).toHaveCount(0);
  await admin.context().close();

  const fresh = await pageAs(browser, "receptionist");
  await visit(fresh, "/agenda");
  const countAfter = (await menuItem(fresh).textContent()) ?? "";
  await fresh.context().close();

  expect(countAfter).not.toBe(countBefore);
  await expect(menuItem(page)).toHaveText(countAfter);
});
