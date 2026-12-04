import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { liveMessageTopics } from "#/lib/live-updates.ts";
import { accessChangedCode, liveCallerHeader } from "#/organization/live-channel.ts";
import {
  adminCaller,
  expectOk,
  setUpTestOrganization,
  theOffice,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import { betterAuthSession } from "#/server/auth.ts";
import {
  addUser,
  appRequest,
  applyAuthMigrations,
  authEnv,
  postToAuth,
  signIn,
  stubBreachedPasswords,
} from "#/server/auth.test-support.ts";
import { resolveCaller } from "#/server/caller.ts";
import { serveLiveSocket } from "#/server/live-socket.ts";

// The Worker's step in front of the live channel (docs/adr/0016-live-updates-by-signal.md),
// with Better Auth's sessions, and the organization's object on Better Auth's accounts.

vi.mock(import("#/organization/accounts.ts"), async (original) => {
  const accounts = await original();
  return { ...accounts, accountsFor: () => accounts.accountsFor(authEnv) };
});

beforeAll(() => applyAuthMigrations());
beforeEach(() => stubBreachedPasswords());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const appOrigin = "https://underthing.test";
const verify = betterAuthSession(authEnv);

function upgrade(headers: Record<string, string> = {}) {
  return new Request(`${appOrigin}/api/live`, {
    headers: { upgrade: "websocket", origin: appOrigin, ...headers },
  });
}

function openLive(request: Request) {
  return serveLiveSocket(request, authEnv, "betterAuth", verify);
}

/** A receptionist of the organization, signed in: their user, password and session cookie. */
async function signedInMember(organization: OrganizationStub, organizationId: string) {
  const user = await addUser(organizationId);
  expectOk(
    await organization.addMember(adminCaller, {
      userId: user.userId,
      name: "Rita Paz",
      email: user.email,
      roles: ["receptionist"],
    }),
  );
  return { ...user, cookie: await signIn(user) };
}

async function openSocket(cookie: string) {
  const opened = await openLive(upgrade({ cookie }));
  const socket = opened.webSocket;
  if (opened.status !== 101 || !socket) {
    throw new Error(`no socket: ${opened.status}`);
  }
  socket.accept();
  return socket;
}

function closeCodeOf(socket: WebSocket) {
  return new Promise<number>((resolve) => {
    socket.addEventListener("close", (event) => resolve(event.code));
  });
}

/** Moves the clock past the minute a session's signed cookie cache is trusted. */
function pastTheCookieCache() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + 61_000);
}

async function sessionResolves(cookie: string) {
  return (await resolveCaller(appRequest(cookie), authEnv, "betterAuth", verify)).ok;
}

describe("the Worker's live socket", () => {
  it("is refused with no session", async () => {
    const response = await openLive(upgrade());

    expect(response.status).toBe(401);
    expect(response.webSocket).toBeNull();
  });

  it("takes the member from the verified session, never from a header the browser sends", async () => {
    const { organizationId } = await setUpTestOrganization();
    const stranger = await addUser(organizationId);

    const response = await openLive(
      upgrade({ cookie: await signIn(stranger), [liveCallerHeader]: adminCaller.userId }),
    );

    expect(response.status).toBe(401);
  });

  it("is refused from a page of another origin, or with no origin", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    const member = await signedInMember(organization, organizationId);

    const foreign = await openLive(upgrade({ cookie: member.cookie, origin: "https://evil.test" }));
    const withoutOrigin = new Request(`${appOrigin}/api/live`, {
      headers: { upgrade: "websocket", cookie: member.cookie },
    });

    expect(foreign.status).toBe(403);
    expect(foreign.webSocket).toBeNull();
    expect((await openLive(withoutOrigin)).status).toBe(403);
  });

  it("stays open after its session is signed out, and a new socket is refused once the cookie cache expires", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    const member = await signedInMember(organization, organizationId);
    const socket = await openSocket(member.cookie);
    const signalled = new Promise<readonly string[]>((resolve) => {
      socket.addEventListener("message", (event) => resolve(liveMessageTopics(event.data)));
    });

    await postToAuth("sign-out", {}, { cookie: member.cookie });
    pastTheCookieCache();
    expectOk(
      await organization.createRoom(adminCaller, {
        officeId: (await theOffice(organization)).id,
        name: "Box",
      }),
    );

    expect(await signalled).toContain("calendar");
    expect((await openLive(upgrade({ cookie: member.cookie }))).status).toBe(401);
  });

  it("closes a deactivated member's socket at once, and refuses their sessions once the cookie cache expires", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    const member = await signedInMember(organization, organizationId);
    const otherBrowser = await signIn(member);
    const closed = closeCodeOf(await openSocket(otherBrowser));

    expectOk(
      await organization.setMemberActive(adminCaller, { memberId: member.userId, active: false }),
    );

    expect(await closed).toBe(accessChangedCode);
    pastTheCookieCache();
    expect(await sessionResolves(member.cookie)).toBe(false);
    expect(await sessionResolves(otherBrowser)).toBe(false);
  });

  it("closes the member's socket when an admin resets their starting password, and refuses their sessions once the cookie cache expires", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    const member = await signedInMember(organization, organizationId);
    const otherBrowser = await signIn(member);
    const closed = closeCodeOf(await openSocket(otherBrowser));

    expectOk(
      await organization.setStartingPassword(adminCaller, {
        memberId: member.userId,
        password: "another-start",
      }),
    );

    expect(await closed).toBe(accessChangedCode);
    pastTheCookieCache();
    expect(await sessionResolves(member.cookie)).toBe(false);
    expect(await sessionResolves(otherBrowser)).toBe(false);
  });
});
