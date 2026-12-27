import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * Waits until React has hydrated the page the browser loaded (the
 * `data-hydrated` mark of src/components/hydration-mark.tsx). The server's HTML shows
 * the page before its handlers answer: a click there does nothing or leaves the app for
 * a full page load, and text typed there is lost when React hydrates. A spec waits for
 * this after every full page load: `visit`, and any step of the app that loads it afresh,
 * as a sign-in does.
 *
 * @public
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
