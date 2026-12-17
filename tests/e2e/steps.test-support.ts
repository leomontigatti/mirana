import { expect } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";

import { formatLocalDate } from "#/lib/dates.ts";

import { medicalServiceName, organizationName, storageStateOf } from "./world.test-support.ts";
import type { E2eRole } from "./world.test-support.ts";

// Browser steps more than one spec takes. Locators go by role and accessible
// name; a date or a time in a name is the data the spec chose, never copy.

/**
 * Waits until React has hydrated the page the browser loaded (the
 * `data-hydrated` mark of src/components/hydration-mark.tsx). The server's HTML shows the page before
 * its handlers answer: a click there does nothing or leaves the app for a full
 * page load, and text typed there is lost when React hydrates. A spec waits for
 * this after every full page load: `visit`, and a sign-in or sign-out, which
 * load the app afresh (src/lib/session-change.ts).
 */
export async function waitForHydration(page: Page) {
  await expect(page.locator("[data-hydrated]")).toBeAttached();
}

/**
 * Loads `url`, ready to use. Specs load a page only through this (the
 * `tests/no-bare-goto` lint rule).
 */
export async function visit(page: Page, url: string) {
  // oxlint-disable-next-line tests/no-bare-goto -- the one load the rule points to
  await page.goto(url);
  await waitForHydration(page);
}

/**
 * Opens the account menu from the sidebar's organization and checks that it
 * names `member`: who is signed in.
 */
export async function expectSignedInAs(page: Page, member: string) {
  await waitForHydration(page);
  await page.getByRole("button", { name: organizationName, exact: true }).click();
  await expect(page.getByRole("menu").getByText(member, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
}

/**
 * Holds every server function call for `ms` before it reaches the server, as a
 * slow network would: the window the form-page and search races open in.
 * Server functions are the app's own calls (`/_serverFn/`), so a page load and
 * the browser's assets are not held.
 */
export async function holdServerFunctions(page: Page, ms: number, writesMs = ms) {
  await page.route("**/_serverFn/**", async (route) => {
    const wait = route.request().method() === "POST" ? writesMs : ms;
    await new Promise((resolve) => {
      setTimeout(resolve, wait);
    });
    await route.continue().catch(() => {
      // The page moved on and dropped the request: nothing to continue.
    });
  });
}

/** The calendar cell that books `date` at `time`, while it is free. */
export function freeCell(page: Page, date: string, time: string) {
  return page.getByRole("button", { name: new RegExp(`${formatLocalDate(date)}.*${time}`) });
}

/** An appointment's card on the calendar, by its start and its patient. */
export function appointmentCard(page: Page, time: string, patient: string) {
  return page.getByRole("button", { name: new RegExp(`${time}.*${patient}`) });
}

/** Opens the booking dialog from the free cell at `date` and `time` of the agenda. */
export async function openBooking(page: Page, date: string, time: string) {
  await visit(page, `/agenda?fecha=${date}`);
  await freeCell(page, date, time).click();
  await page.getByRole("combobox", { name: "Paciente" }).waitFor();
}

/**
 * Picks `option` in a select (shadcn's `Select`, whose list opens in a popup
 * outside the box), found by its label.
 */
export async function pickOption(page: Page, label: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
}

/** Picks the seeded medical service, and goes on to the booking's confirmation. */
export async function selectMedicalService(page: Page) {
  // The option names the service and its duration; the spec knows the name.
  await pickOption(page, "Prestación", new RegExp(medicalServiceName));
  await page.getByRole("button", { name: "Siguiente" }).click();
}

/** Picks `patient`, which goes on by itself, and the medical service: all a clicked cell leaves to ask. */
export async function fillBooking(page: Page, patient: string) {
  await page.getByRole("combobox", { name: "Paciente" }).fill(patient);
  await page.getByRole("option", { name: patient }).click();
  await selectMedicalService(page);
}

/** A page in a browser context of its own, signed in as `role`: a second member at the same time. */
export async function pageAs(browser: Browser, role: E2eRole) {
  const context = await browser.newContext({ storageState: storageStateOf(role) });
  return context.newPage();
}
