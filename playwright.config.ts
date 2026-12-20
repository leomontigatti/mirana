import process from "node:process";

import { defineConfig, devices } from "@playwright/test";

import { localSecretNames } from "./cloudflare.config.ts";
import { e2e } from "./tests/e2e/environment.ts";

// The browser suite (tests/e2e/README.md). `pnpm test:e2e` builds in the `e2e`
// mode, clears the suite's object storage (`tests/e2e/prepare.ts`), then runs
// this: the built Worker served by `vp preview` with the dev sign-in, Chromium only. The `setup` project signs each role in once;
// every spec starts signed in from the state it saved. The `real-sign-in`
// project alone drives a second server of the same build with Better Auth.

const ci = Boolean(process.env.CI);

/** `env` with every name the `e2e` build reads unset, before a server sets its own. */
const cleared = ["env", ...localSecretNames.map((name) => `-u ${name}`)].join(" ");

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results/e2e",
  forbidOnly: ci,
  // No retries: a spec that passes on its second try is a flake to fix, and
  // the job is meant to become required only after weeks without one.
  retries: 0,
  workers: ci ? 2 : undefined,
  reporter: ci ? [["github"], ["list"]] : "list",
  use: {
    baseURL: e2e.origin,
    viewport: { width: 1440, height: 900 },
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      testMatch: /\.spec\.ts/,
      testIgnore: /real-sign-in\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "real-sign-in",
      testMatch: /real-sign-in\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        baseURL: e2e.real.origin,
      },
    },
  ],
  webServer: [
    {
      // The `e2e` build declares the local names (cloudflare.config.ts). Each server
      // clears them from its environment and sets its own, and `MIRANA_E2E_STATE`
      // keeps it off any `.env` (vite.config.ts), so a secret in the shell or a local
      // file cannot switch the suite off the dev sign-in or reach a real model.
      command: [
        cleared,
        `MIRANA_E2E_STATE=${e2e.stateDirectory}`,
        "DEV_SIGN_IN=true",
        // underthing's channel answered inside the Worker (`src/dev/fake-channel.ts`):
        // the dev seed connects a made-up number, so a reply from the inbox goes out,
        // and the live-inbox spec delivers a patient's message through it.
        "WHATSAPP_FAKE_CHANNEL=true",
        // WhatsApp on, which a deployed Worker has off: the suite drives its screens.
        "WHATSAPP_ENABLED=true",
        // Two previews of one build run at once; Vite+ locks to one unless told.
        `pnpm exec vp preview --port ${e2e.port} --strictPort --bypass-lock`,
      ].join(" "),
      url: `${e2e.origin}/ingresar`,
      reuseExistingServer: false,
      stdout: "pipe",
    },
    {
      // Better Auth's tables in the server's own local D1, then the build with
      // its secret, and the setup secret the spec creates its organization with.
      command: [
        `pnpm auth:migrate --persist-to ${e2e.real.stateDirectory}`,
        `&& ${cleared}`,
        `MIRANA_E2E_STATE=${e2e.real.stateDirectory}`,
        `BETTER_AUTH_SECRET=${e2e.real.authSecret}`,
        `SETUP_SECRET=${e2e.real.setupSecret}`,
        `pnpm exec vp preview --port ${e2e.real.port} --strictPort --bypass-lock`,
      ].join(" "),
      url: `${e2e.real.origin}/ingresar`,
      reuseExistingServer: false,
      stdout: "pipe",
    },
  ],
});
