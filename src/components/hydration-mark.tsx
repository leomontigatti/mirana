import { useHydrated } from "@tanstack/react-router";

/**
 * An empty, hidden mark that appears once React has hydrated the page around
 * it and its handlers answer: the browser suite waits for it before it acts on
 * a loaded page (`waitForHydration` in tests/e2e/steps.test-support.ts).
 *
 * It sits in each top-level route, inside the router's one Suspense boundary
 * under the root, so it shows only once the whole matched page has hydrated,
 * never while the shell alone has.
 */
export function HydrationMark() {
  return useHydrated() ? <span hidden data-hydrated="" /> : null;
}
