import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { betterAuthSession, endOtherSessions } from "#/server/auth.ts";
import {
  addUser,
  appRequest,
  applyAuthMigrations,
  authEnv,
  postToAuth,
  signIn,
} from "#/test-support/better-auth.ts";

import { authMode, devOrganizationId, devUserCookie, resolveCaller } from "#/server/caller.ts";
import type { VerifySession, WorkerEnv } from "#/server/caller.ts";

const bindings: WorkerEnv = env;

const idOf = (organizationId: string) =>
  bindings.ORGANIZATION.idFromName(organizationId).toString();

/** A session verifier that accepts one token, as a provider would after checking it. */
function verifierFor(token: string, session: { userId: string; organizationClaim: unknown }) {
  const verify: VerifySession = (request) =>
    Promise.resolve(request.headers.get("authorization") === `Bearer ${token}` ? session : null);
  return verify;
}

const noSession: VerifySession = () => Promise.resolve(null);

function request(headers: Record<string, string> = {}, url = "https://underthing.test/agenda") {
  return new Request(url, { headers });
}

describe("the request-to-caller step, with a verified session", () => {
  const verify = verifierFor("good-token", { userId: "user-1", organizationClaim: "org-a" });

  it("takes the caller and the organization from the verified session", async () => {
    const resolved = await resolveCaller(
      request({ authorization: "Bearer good-token" }),
      bindings,
      "betterAuth",
      verify,
    );

    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.caller).toEqual({ userId: "user-1" });
      expect(resolved.organizationId).toBe("org-a");
      expect(resolved.organization.id.toString()).toBe(idOf("org-a"));
    }
  });

  it("ignores any organization the browser names", async () => {
    const resolved = await resolveCaller(
      request(
        { authorization: "Bearer good-token", "x-organization": "org-b", cookie: "org=org-b" },
        "https://underthing.test/agenda?organizationId=org-b",
      ),
      bindings,
      "betterAuth",
      verify,
    );

    expect(resolved.ok && resolved.organizationId).toBe("org-a");
  });

  it("refuses a request whose token does not verify", async () => {
    const resolved = await resolveCaller(
      request({ authorization: "Bearer forged-token" }),
      bindings,
      "betterAuth",
      verify,
    );

    expect(resolved).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("refuses a verified session with no organization claim", async () => {
    const resolved = await resolveCaller(
      request({ authorization: "Bearer good-token" }),
      bindings,
      "betterAuth",
      verifierFor("good-token", { userId: "user-1", organizationClaim: "" }),
    );

    expect(resolved).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("refuses the dev sign-in's cookie", async () => {
    const resolved = await resolveCaller(
      request({ cookie: `${devUserCookie}=user-1` }),
      bindings,
      "betterAuth",
      noSession,
    );

    expect(resolved).toEqual({ ok: false, reason: "unauthenticated" });
  });
});

describe("the request-to-caller step, with Better Auth", () => {
  const verify = betterAuthSession(authEnv);
  const resolve = (request: Request) => resolveCaller(request, authEnv, "betterAuth", verify);

  beforeAll(() => applyAuthMigrations());

  it("takes the caller and the organization from the signed-in session", async () => {
    const user = await addUser("org-a");

    const resolved = await resolve(appRequest(await signIn(user)));

    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.caller).toEqual({ userId: user.userId });
      expect(resolved.organizationId).toBe("org-a");
      expect(resolved.organization.id.toString()).toBe(idOf("org-a"));
    }
  });

  it("refuses a request with no session", async () => {
    expect(await resolve(request())).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("refuses a session whose user has no organization", async () => {
    const user = await addUser("");

    expect(await resolve(appRequest(await signIn(user)))).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
  });

  it("refuses a signed-out session once its cookie cache has expired", async () => {
    const user = await addUser("org-a");
    const cookie = await signIn(user);
    expect((await postToAuth("sign-out", {}, { cookie })).status).toBe(200);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 61_000);

      expect(await resolve(appRequest(cookie))).toEqual({ ok: false, reason: "unauthenticated" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses the user's other sessions once theirs ends them and the cookie cache expires, and keeps theirs", async () => {
    const user = await addUser("org-a");
    const current = await signIn(user);
    const otherBrowser = await signIn(user);

    await endOtherSessions(authEnv, appRequest(current));
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 61_000);

      expect(await resolve(appRequest(otherBrowser))).toEqual({
        ok: false,
        reason: "unauthenticated",
      });
      expect((await resolve(appRequest(current))).ok).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the request-to-caller step, in dev", () => {
  it("takes the caller from the dev cookie, in the dev organization", async () => {
    const resolved = await resolveCaller(
      request({ cookie: `other=1; ${devUserCookie}=user-2` }),
      bindings,
      "dev",
      noSession,
    );

    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.caller).toEqual({ userId: "user-2" });
      expect(resolved.organization.id.toString()).toBe(idOf(devOrganizationId));
    }
  });

  it("ignores a session token", async () => {
    const resolved = await resolveCaller(
      request({ authorization: "Bearer good-token" }),
      bindings,
      "dev",
      verifierFor("good-token", { userId: "user-1", organizationClaim: "org-a" }),
    );

    expect(resolved).toEqual({ ok: false, reason: "unauthenticated" });
  });
});

describe("the sign-in mode", () => {
  const base = {
    ORGANIZATION: bindings.ORGANIZATION,
    WHATSAPP_DIRECTORY: bindings.WHATSAPP_DIRECTORY,
    AUTH_DB: bindings.AUTH_DB,
  };

  it("is the dev sign-in with no Better Auth secret on the dev server, or with DEV_SIGN_IN", () => {
    expect(authMode(base, true)).toBe("dev");
    expect(authMode({ ...base, DEV_SIGN_IN: "true" }, false)).toBe("dev");
  });

  it("is Better Auth's with its secret, on the dev server or in a build", () => {
    expect(authMode({ ...base, BETTER_AUTH_SECRET: "s" }, true)).toBe("betterAuth");
    expect(authMode({ ...base, BETTER_AUTH_SECRET: "s" }, false)).toBe("betterAuth");
  });

  it("names Better Auth's secret when a build has no secret and no DEV_SIGN_IN", () => {
    expect(() => authMode(base, false)).toThrow(/BETTER_AUTH_SECRET/);
  });
});
