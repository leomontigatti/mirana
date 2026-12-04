import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { betterAuthSession } from "#/server/auth.ts";
import {
  addUser,
  appRequest,
  applyAuthMigrations,
  authEnv,
  cookiesFrom,
  postToAuth,
  signIn,
} from "#/server/auth.test-support.ts";
import { resolveCaller } from "#/server/caller.ts";
import { handleSetupRequest } from "#/server/organization-setup.ts";

// The organization's object creates its first admin through the accounts
// Better Auth's secret picks, as a deployed Worker with the secret does.
vi.mock(import("#/organization/accounts.ts"), async (original) => {
  const accounts = await original();
  return { ...accounts, accountsFor: () => accounts.accountsFor(authEnv) };
});

beforeAll(() => applyAuthMigrations());

describe("signing in at /api/auth", () => {
  it("lets the first admin the setup created in, and their calls reach their organization", async () => {
    const name = `Consultorios ${crypto.randomUUID()}`;
    const setUp = await handleSetupRequest(
      new Request("https://underthing.test/api/setup", {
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

  it("deletes the session row at sign-out", async () => {
    const user = await addUser("org-a");
    const cookie = await signIn(user);

    const response = await postToAuth("sign-out", {}, cookie);

    expect(response.status).toBe(200);
    expect(
      await env.AUTH_DB.prepare("select id from session where user_id = ?")
        .bind(user.userId)
        .first(),
    ).toBeNull();
  });
});
