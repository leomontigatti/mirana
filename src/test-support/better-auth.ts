import { applyD1Migrations, env } from "cloudflare:test";
import type { D1Migration } from "cloudflare:test";
import { vi } from "vite-plus/test";

import { createCredentialUser, handleAuthRequest } from "#/server/auth.ts";
import type { WorkerEnv } from "#/server/caller.ts";

// Better Auth in the Workers tests: the test pool's `AUTH_DB`, with the
// migrations `vite.config.ts` reads, and a made-up secret.

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_AUTH_MIGRATIONS: D1Migration[];
    }
  }
}

export const authEnv: WorkerEnv = {
  ...env,
  BETTER_AUTH_SECRET: "a-test-secret-of-at-least-32-chars",
};

/** Brings the test file's `AUTH_DB` to the latest schema; run it before the first test. */
export function applyAuthMigrations() {
  return applyD1Migrations(env.AUTH_DB, env.TEST_AUTH_MIGRATIONS);
}

async function sha1(text: string) {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/**
 * Stands in for Have I Been Pwned's range API, the one network call Better
 * Auth's accounts make: `breached` are the passwords it knows. Undo it with
 * `vi.restoreAllMocks()`.
 */
export function stubBreachedPasswords(breached: readonly string[] = []) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== "api.pwnedpasswords.com") {
      throw new Error(`An unexpected fetch of ${url.href}`);
    }
    const prefix = url.pathname.slice("/range/".length);
    const hashes = await Promise.all(breached.map(sha1));
    const lines = hashes
      .filter((hash) => hash.startsWith(prefix))
      .map((hash) => `${hash.slice(5)}:3`);
    return new Response(lines.join("\r\n"));
  });
}

const origin = "https://mirana.test";

/** A user who signs in with `password`, on a fresh email unless one is given. */
export async function addUser(
  organizationId: string,
  user: { email?: string; password?: string } = {},
) {
  const email = user.email ?? `${crypto.randomUUID()}@example.com`;
  const password = user.password ?? "the-password";
  const created = await createCredentialUser(authEnv, {
    name: "Ana Gómez",
    email,
    password,
    organizationId,
  });
  if (!created.ok) {
    throw new Error(`addUser: ${created.reason}`);
  }
  return { userId: created.userId, email, password };
}

function randomAddress() {
  const [a, b, c] = crypto.getRandomValues(new Uint8Array(3));
  return `10.${a}.${b}.${c}`;
}

/**
 * `POST /api/auth/<path>` with a JSON body, as the browser sends it from the
 * app's own origin through Cloudflare. It comes from an address of its own
 * unless `headers` names one in `cf-connecting-ip`, so no test spends another's
 * sign-in attempts.
 */
export function postToAuth(
  path: string,
  body: Record<string, string>,
  headers: Record<string, string> = {},
  { from = origin, workerEnv = authEnv }: { from?: string; workerEnv?: WorkerEnv } = {},
) {
  return handleAuthRequest(
    new Request(`${from}/api/auth/${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: from,
        "cf-connecting-ip": randomAddress(),
        ...headers,
      },
      body: JSON.stringify(body),
    }),
    workerEnv,
  );
}

/** The `cookie` header a browser sends back after `response`. */
export function cookiesFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

/** Signs `user` in over HTTP and returns the session's cookies. */
export async function signIn(user: { email: string; password: string }) {
  const response = await postToAuth("sign-in/email", user);
  if (!response.ok) {
    throw new Error(`signIn: ${response.status}`);
  }
  return cookiesFrom(response);
}

/** A request to the app carrying `cookie`. */
export function appRequest(cookie: string) {
  return new Request(`${origin}/agenda`, { headers: { cookie } });
}
