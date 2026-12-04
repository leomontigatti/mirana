import { applyD1Migrations, env } from "cloudflare:test";
import type { D1Migration } from "cloudflare:test";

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

const origin = "https://underthing.test";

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

/** `POST /api/auth/<path>` with a JSON body, as the browser sends it from the app's own origin. */
export function postToAuth(path: string, body: Record<string, string>, cookie?: string) {
  const headers = new Headers({ "content-type": "application/json", origin });
  if (cookie) {
    headers.set("cookie", cookie);
  }
  return handleAuthRequest(
    new Request(`${origin}/api/auth/${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    authEnv,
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
