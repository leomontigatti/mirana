import { env } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { accountsFor } from "#/organization/accounts.ts";
import { betterAuthSession, handleAuthRequest, signInRateLimit } from "#/server/auth.ts";
import {
  addUser,
  appRequest,
  applyAuthMigrations,
  authEnv,
  cookiesFrom,
  postToAuth,
  signIn,
  stubBreachedPasswords,
} from "#/test-support/better-auth.ts";
import { resolveCaller } from "#/server/caller.ts";
import { handleSetupRequest } from "#/server/organization-setup.ts";

beforeAll(() => applyAuthMigrations());
beforeEach(() => stubBreachedPasswords());
afterEach(() => vi.restoreAllMocks());

describe("signing in at /api/auth", () => {
  it("lets the first admin the setup created in, and their calls reach their organization", async () => {
    const name = `Consultorios ${crypto.randomUUID()}`;
    const setUp = await handleSetupRequest(
      new Request("https://mirana.test/api/setup", {
        method: "POST",
        headers: { authorization: "Bearer the-setup-secret" },
        body: JSON.stringify({
          organizationName: name,
          office: { name: "Sede Centro", address: "Colón 100" },
          adminName: "Ana Gómez",
          adminEmail: "Admin@Example.com",
          password: "starting-password",
        }),
      }),
      { ...authEnv, SETUP_SECRET: "the-setup-secret" },
    );
    const { organizationId, userId } = await setUp.json<{
      organizationId: string;
      userId: string;
    }>();

    const response = await postToAuth("sign-in/email", {
      email: "admin@example.com",
      password: "starting-password",
    });

    expect(response.status).toBe(200);
    const resolved = await resolveCaller(
      appRequest(cookiesFrom(response)),
      authEnv,
      "betterAuth",
      betterAuthSession(authEnv),
    );
    expect(resolved.ok && resolved).toMatchObject({ caller: { userId }, organizationId });
    if (resolved.ok) {
      expect(await resolved.organization.viewer(resolved.caller)).toMatchObject({
        ok: true,
        viewer: { organizationName: name, mustChangePassword: true },
      });
    }
  });

  it("refuses a wrong password and an unknown email alike, and sets no session", async () => {
    const user = await addUser("org-a");

    const wrongPassword = await postToAuth("sign-in/email", {
      email: user.email,
      password: "not-the-password",
    });
    const unknownEmail = await postToAuth("sign-in/email", {
      email: "nobody@example.com",
      password: user.password,
    });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
    expect(wrongPassword.headers.getSetCookie()).toEqual([]);
    expect(unknownEmail.headers.getSetCookie()).toEqual([]);
  });

  it("sets the session cookie Secure, HttpOnly and SameSite=Lax", async () => {
    const user = await addUser("org-a");

    const response = await postToAuth("sign-in/email", user);

    const session = response.headers
      .getSetCookie()
      .find((cookie) => cookie.includes("session_token="));
    expect(session).toBeDefined();
    const attributes = session?.split(";").map((part) => part.trim().toLowerCase());
    expect(attributes).toEqual(expect.arrayContaining(["secure", "httponly", "samesite=lax"]));
  });

  it("refuses a deactivated member as banned, and lets them in again once reactivated", async () => {
    const user = await addUser("org-a");
    await signIn(user);
    await accountsFor(authEnv).ban(user.userId);

    const refused = await postToAuth("sign-in/email", user);

    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "BANNED_USER" });
    expect(refused.headers.getSetCookie()).toEqual([]);

    await accountsFor(authEnv).unban(user.userId);
    expect((await postToAuth("sign-in/email", user)).status).toBe(200);
  });

  it("gives a deactivated member's wrong password the refusal anyone gets", async () => {
    const user = await addUser("org-a");
    await accountsFor(authEnv).ban(user.userId);

    const response = await postToAuth("sign-in/email", { email: user.email, password: "not-it" });

    expect(response.status).toBe(401);
  });

  it("is not open to sign-up", async () => {
    const response = await postToAuth("sign-up/email", {
      name: "Intrusa",
      email: "intrusa@example.com",
      password: "a-password",
    });

    expect(response.ok).toBe(false);
    expect(
      await env.AUTH_DB.prepare("select id from user where email = ?")
        .bind("intrusa@example.com")
        .first(),
    ).toBeNull();
  });

  it("with BETTER_AUTH_URL set, lets in a sign-in from that address and refuses one from another", async () => {
    const user = await addUser("org-a");
    const urlEnv = { ...authEnv, BETTER_AUTH_URL: "https://app.mirana.test" };
    const signInFrom = (origin: string) =>
      handleAuthRequest(
        new Request(`${origin}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin },
          body: JSON.stringify({ email: user.email, password: user.password }),
        }),
        urlEnv,
      );

    expect((await signInFrom("https://app.mirana.test")).ok).toBe(true);
    expect((await signInFrom("https://elsewhere.test")).status).toBe(403);
  });
});

describe("the routes /api/auth serves", () => {
  it.each(["change-password", "update-user", "revoke-sessions", "request-password-reset"])(
    "answers 404 to %s, with a valid session too",
    async (path) => {
      const user = await addUser("org-a");
      const cookie = await signIn(user);

      const response = await postToAuth(
        path,
        { currentPassword: user.password, newPassword: "another-password", name: "Eva" },
        { cookie },
      );

      expect(response.status).toBe(404);
    },
  );

  it("answers 404 to a GET of the session", async () => {
    const user = await addUser("org-a");
    const cookie = await signIn(user);

    const response = await handleAuthRequest(
      new Request("https://mirana.test/api/auth/get-session", { headers: { cookie } }),
      authEnv,
    );

    expect(response.status).toBe(404);
  });
});

describe("the sign-in rate limit", () => {
  async function spendAttempts(
    email: string,
    headers: (attempt: number) => Record<string, string>,
  ) {
    for (let attempt = 0; attempt < signInRateLimit.max; attempt++) {
      const response = await postToAuth(
        "sign-in/email",
        { email, password: "not-the-password" },
        headers(attempt),
      );
      expect(response.status).toBe(401);
    }
  }

  it("refuses an address over the limit, the right password too, while another address gets in", async () => {
    const user = await addUser("org-a");
    await spendAttempts(user.email, () => ({ "cf-connecting-ip": "203.0.113.7" }));

    const refused = await postToAuth("sign-in/email", user, { "cf-connecting-ip": "203.0.113.7" });

    expect(refused.status).toBe(429);
    expect(refused.headers.getSetCookie()).toEqual([]);
    const elsewhere = await postToAuth("sign-in/email", user, {
      "cf-connecting-ip": "203.0.113.8",
    });
    expect(elsewhere.status).toBe(200);
  });

  it("counts by CF-Connecting-IP, whatever X-Forwarded-For says", async () => {
    const user = await addUser("org-a");
    await spendAttempts(user.email, (attempt) => ({
      "cf-connecting-ip": "203.0.113.9",
      "x-forwarded-for": `198.51.100.${attempt}`,
    }));

    const refused = await postToAuth("sign-in/email", user, {
      "cf-connecting-ip": "203.0.113.9",
      "x-forwarded-for": "198.51.100.200",
    });

    expect(refused.status).toBe(429);
  });
});
