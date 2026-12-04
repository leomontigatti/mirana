import * as z from "zod";

// Signing in with email and password, from `/ingresar`. The browser posts to
// Better Auth's own route (`src/server/auth.ts`), so every attempt reaches the
// one path its rate limit and Cloudflare's rate-limiting rule both count
// (docs/operations/infrastructure.md). Its answer sets the session's cookies.

export type Fetcher = typeof fetch;

type PasswordSignIn =
  | { ok: true }
  | { ok: false; reason: "missingCredentials" | "wrongCredentials" | "deactivated" | "throttled" };

const banned = z.object({ code: z.literal("BANNED_USER") });

/**
 * An empty email or password is refused before anything is posted. A wrong
 * password and an unknown email get the same refusal, so the answer does not
 * tell whether the email exists; a deactivated member with the right password
 * is told so. Throws on any other answer.
 */
export async function signInWithPassword(
  credentials: { email: string; password: string },
  fetcher: Fetcher = fetch,
): Promise<PasswordSignIn> {
  const email = credentials.email.trim();
  if (email === "" || credentials.password === "") {
    return { ok: false, reason: "missingCredentials" };
  }
  const response = await fetcher("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: credentials.password }),
  });
  if (response.ok) {
    return { ok: true };
  }
  if (response.status === 429) {
    return { ok: false, reason: "throttled" };
  }
  // Better Auth answers 401 for both, and 400 for an empty or malformed email.
  if (response.status === 401 || response.status === 400) {
    return { ok: false, reason: "wrongCredentials" };
  }
  if (response.status === 403 && banned.safeParse(await response.json()).success) {
    return { ok: false, reason: "deactivated" };
  }
  throw new Error(`The sign-in answered ${response.status}`);
}
