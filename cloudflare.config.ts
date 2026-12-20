import { bindings, defineConfig, exports } from "cf/config";

/** `AUTH_DB`'s database: `cf d1` names one by its id alone (`pnpm auth:migrate`). */
export const authDatabaseId = "ffdb5ee0-d463-457b-bf11-e28e0cd46d65";

/**
 * The secrets a deployed Worker cannot run without: Better Auth's, which signs its
 * cookies and picks its sign-in; its URL, the app's full address; and the key that
 * seals what the app encrypts (src/organization/encryption.ts). A declared secret is
 * required, so a deploy that lacks one fails (docs/operations/infrastructure.md
 * § Worker secrets). The optional ones are set on the deployed Worker when needed and
 * declared only locally, below.
 */
const required = {
  BETTER_AUTH_SECRET: bindings.secret(),
  BETTER_AUTH_URL: bindings.secret(),
  ORGANIZATION_ENCRYPTION_KEY: bindings.secret(),
};

/**
 * What only a local mode passes to the Worker, from `.env`, `.dev.vars` or the
 * shell, since locally a name reaches the Worker only when declared. A production
 * build declares none of them, so it can never carry the dev sign-in.
 */
const localOnly = {
  // Lets `pnpm setup:organization` create an organization; without it the
  // setup endpoint answers 404.
  SETUP_SECRET: bindings.secret(),
  // The patient assistant's model's key (src/organization/assistant-model.ts).
  ANTHROPIC_API_KEY: bindings.secret(),
  // "true" serves the dev sign-in from a build, for the browser suite.
  DEV_SIGN_IN: bindings.secret(),
  // "true" answers the channel's calls inside the Worker (src/dev/fake-channel.ts).
  WHATSAPP_FAKE_CHANNEL: bindings.secret(),
  // "true" fakes the assistant's model inside the Worker (src/dev/fake-model.ts).
  ASSISTANT_FAKE_MODEL: bindings.secret(),
  // "true" switches WhatsApp on (src/lib/whatsapp-switch.ts): the dev server's
  // `.env.local` and the browser suite set it; a deployed Worker has it off, below.
  WHATSAPP_ENABLED: bindings.secret(),
};

/**
 * The deployment's WhatsApp switch: only "true" turns it on. v1 ships without
 * WhatsApp (docs/domain/README.md), so its screens hide and no message to a
 * patient is queued or sent (docs/operations/infrastructure.md § Worker settings).
 */
const deployed = { WHATSAPP_ENABLED: bindings.text("false") };

/** Every name a local mode reads from the environment: the browser suite clears them. */
export const localSecretNames = [...Object.keys(required), ...Object.keys(localOnly)];

/** The dev server, and the browser suite's build (`--mode e2e`). */
const localModes = new Set(["development", "e2e"]);

// The Worker `mirana`: its build, its deploy (`pnpm exec cf deploy`) and the
// Workers tests all read this file (ADR-0021). Production runs one copy, built
// in the `production` mode; a tool that names no mode gets the deployed shape.
export default defineConfig(({ mode }) => {
  const local = mode !== undefined && localModes.has(mode);
  // The Workers tests (the `test` mode) declare no secret: each test file sets
  // what it needs (`miniflare.bindings` in vite.config.ts), and nothing in a
  // developer's `.env` reaches them.
  const secrets = mode === "test" ? {} : { ...required, ...(local ? localOnly : deployed) };
  return {
    worker: {
      name: "mirana",
      compatibilityDate: "2026-10-20",
      compatibilityFlags: ["nodejs_compat"],
      // A custom entry, so the Durable Object class is exported beside Start's handler.
      entrypoint: "./src/server.ts",
      observability: { enabled: true },
      // Served only on the custom domain, where the zone's sign-in rate-limiting rule runs
      // (docs/operations/infrastructure.md); a workers.dev address would get around it.
      domains: ["app.rubenssalud.com.ar"],
      workersDev: false,
      previewUrls: false,
      // One SQLite-backed object per organization, holding all its data (ADR-0008).
      // Every class the Worker has today: the old WhatsApp directory's, created and
      // deleted before this file, has nothing left to declare.
      exports: {
        Organization: exports.durableObject({ storage: "sqlite" }),
      },
      env: {
        ORGANIZATION: bindings.durableObject({ worker: "mirana", exportName: "Organization" }),
        // underthing's channel (ADR-0019), which holds every Meta token and secret and
        // makes every call to Meta; it delivers Meta's events to this Worker's
        // ChannelProduct entrypoint (src/server/channel-delivery.ts). The props name
        // mirana to the channel. The dev server and the browser suite answer it inside
        // the Worker instead (WHATSAPP_FAKE_CHANNEL, src/dev/fake-channel.ts).
        CHANNEL: bindings.worker({
          worker: "underthing-channel",
          exportName: "WhatsappChannel",
          props: { product: "mirana", contractVersion: 1 },
        }),
        // Workers AI, which transcribes patients' voice notes (src/organization/transcription.ts).
        // It has no local simulator: the dev server and the tests turn remote bindings
        // off (vite.config.ts).
        AI: bindings.ai({ dev: { remote: true } }),
        // Better Auth's users, accounts and sessions (src/server/auth.ts), with the
        // migrations `pnpm auth:generate` writes to src/server/auth-migrations.
        // Locally `pnpm auth:migrate` applies them; the id is the production database.
        AUTH_DB: bindings.d1({ id: authDatabaseId, name: "mirana-auth" }),
        ...secrets,
        // No Meta setting or secret: the channel holds them all.
      },
    },
  };
});
