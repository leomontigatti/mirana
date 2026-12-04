import { env } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { accountsFor } from "#/organization/accounts.ts";
import type { NewUser } from "#/organization/accounts.ts";
import {
  applyAuthMigrations,
  authEnv,
  postToAuth,
  signIn,
  stubBreachedPasswords,
} from "#/test-support/better-auth.ts";

// Better Auth's side of staff management, on the test pool's `AUTH_DB`, with
// Have I Been Pwned's range API stubbed.

const accounts = accountsFor(authEnv);
const breachedPassword = "breached-password";

function newUser(user: Partial<NewUser> = {}): NewUser {
  return {
    name: "Ana Gómez",
    email: `${crypto.randomUUID()}@example.com`,
    password: "starting-password",
    metadata: { organizationId: "org-a", roles: ["admin"] },
    ...user,
  };
}

async function createdUser(user: NewUser = newUser()) {
  const created = await accounts.createUser(user);
  if (!created.ok) {
    throw new Error(`createdUser: ${created.reason}`);
  }
  return { ...user, userId: created.userId };
}

function signInStatus(user: { email: string; password: string }) {
  return postToAuth("sign-in/email", { email: user.email, password: user.password }).then(
    (response) => response.status,
  );
}

beforeAll(() => applyAuthMigrations());
beforeEach(() => stubBreachedPasswords([breachedPassword]));
afterEach(() => vi.restoreAllMocks());

describe("Better Auth's accounts", () => {
  it("creates a user who signs in with the password, found by email with their organization", async () => {
    const user = await createdUser();

    expect(await accounts.findUserByEmail(user.email.toUpperCase())).toEqual({
      userId: user.userId,
      metadata: { organizationId: "org-a" },
    });
    expect(await signInStatus(user)).toBe(200);
  });

  it("finds no user for an email nobody holds", async () => {
    expect(await accounts.findUserByEmail("nobody@example.com")).toBeUndefined();
  });

  it("refuses an email another user holds, in any organization, as emailTaken", async () => {
    const user = await createdUser();

    const again = await accounts.createUser(
      newUser({ email: user.email, metadata: { organizationId: "org-b", roles: ["admin"] } }),
    );

    expect(again).toEqual({ ok: false, reason: "emailTaken" });
    expect(await accounts.findUserByEmail(user.email)).toEqual({
      userId: user.userId,
      metadata: { organizationId: "org-a" },
    });
    expect(await signInStatus(user)).toBe(200);
  });

  it("refuses a breached password as passwordRejected and creates no user", async () => {
    const user = newUser({ password: breachedPassword });

    expect(await accounts.createUser(user)).toEqual({ ok: false, reason: "passwordRejected" });
    expect(await accounts.findUserByEmail(user.email)).toBeUndefined();
  });

  it("verifies the user's password and refuses any other", async () => {
    const user = await createdUser();

    expect(await accounts.verifyPassword(user.userId, user.password)).toBe(true);
    expect(await accounts.verifyPassword(user.userId, "not-the-password")).toBe(false);
  });

  it("sets a new password, which signs in where the old one no longer does", async () => {
    const user = await createdUser();

    expect(await accounts.setPassword(user.userId, "a-new-password")).toEqual({ ok: true });

    expect(await accounts.verifyPassword(user.userId, "a-new-password")).toBe(true);
    expect(await signInStatus({ ...user, password: "a-new-password" })).toBe(200);
    expect(await signInStatus(user)).toBe(401);
  });

  it("gives a password to a user an interrupted create left without one, who then signs in", async () => {
    const user = await createdUser();
    await env.AUTH_DB.prepare("delete from account where user_id = ?").bind(user.userId).run();
    expect(await signInStatus(user)).toBe(401);

    expect(await accounts.setPassword(user.userId, "a-new-password")).toEqual({ ok: true });

    expect(await signInStatus({ ...user, password: "a-new-password" })).toBe(200);
  });

  it("refuses a breached new password as passwordRejected and keeps the old one", async () => {
    const user = await createdUser();

    expect(await accounts.setPassword(user.userId, breachedPassword)).toEqual({
      ok: false,
      reason: "passwordRejected",
    });

    expect(await accounts.verifyPassword(user.userId, user.password)).toBe(true);
  });

  it("refuses a banned user's sign-in, and lets them in again once unbanned", async () => {
    const user = await createdUser();
    await signIn(user);

    await accounts.ban(user.userId);
    expect(await signInStatus(user)).toBe(403);

    await accounts.unban(user.userId);
    expect(await signInStatus(user)).toBe(200);
  });

  it("deletes a user, whose email is then free", async () => {
    const user = await createdUser();

    await accounts.deleteUser(user.userId);

    expect(await accounts.findUserByEmail(user.email)).toBeUndefined();
    expect((await accounts.createUser(newUser({ email: user.email }))).ok).toBe(true);
  });
});
