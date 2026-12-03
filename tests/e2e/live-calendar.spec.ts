import { expect, test } from "@playwright/test";
import type { Browser } from "@playwright/test";

import { appointmentCard, fillBooking, freeCell, openBooking } from "./steps.test-support.ts";
import { fullName, nextWeek, seededPatients, storageStateOf } from "./world.test-support.ts";

// The calendar's week updates by itself (docs/adr/0016-live-updates-by-signal.md): the
// admin books an appointment in a room's week that reception has open, and
// reception's calendar shows it with no navigation, the cell it took no longer
// offered.

test.use({ storageState: storageStateOf("receptionist") });

async function pageAs(browser: Browser, role: "admin" | "receptionist") {
  const context = await browser.newContext({ storageState: storageStateOf(role) });
  return context.newPage();
}

test("an appointment the admin books shows on the calendar reception has open", async ({
  page,
  browser,
}) => {
  const date = nextWeek(5);
  const time = "10:00";
  const patient = fullName(seededPatients[1]);
  await page.goto(`/agenda?fecha=${date}`);
  await expect(freeCell(page, date, time)).toBeVisible();

  const admin = await pageAs(browser, "admin");
  await openBooking(admin, date, time);
  await fillBooking(admin, patient);
  await admin.getByRole("button", { name: "Dar turno" }).click();
  await expect(appointmentCard(admin, time, patient)).toBeVisible();
  await admin.context().close();

  await expect(appointmentCard(page, time, patient)).toBeVisible();
  await expect(freeCell(page, date, time)).toHaveCount(0);
});
