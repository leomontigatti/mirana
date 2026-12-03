import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vite-plus/test";

import { liveMessageTopics } from "#/lib/live-updates.ts";
import { liveCallerHeader } from "#/organization/live-channel.ts";
import {
  adminCaller,
  expectOk,
  fakeAccounts,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import { serveLiveSocket } from "#/server/live-socket.ts";
import type { VerifySession, WorkerEnv } from "#/server/caller.ts";

// The Worker's step in front of the live channel (docs/adr/0016-live-updates-by-signal.md).

vi.mock(import("#/organization/accounts.ts"), async (original) => ({
  ...(await original()),
  accountsFor: () => fakeAccounts,
}));

const bindings: WorkerEnv = env;

function upgrade(headers: Record<string, string> = {}) {
  return new Request("https://underthing.test/api/live", {
    headers: { upgrade: "websocket", ...headers },
  });
}

describe("the Worker's live socket", () => {
  it("is refused with no session", async () => {
    const noSession: VerifySession = () => Promise.resolve(null);

    const response = await serveLiveSocket(upgrade(), bindings, "clerk", noSession);

    expect(response.status).toBe(401);
    expect(response.webSocket).toBeNull();
  });

  it("takes the member from the verified session, never from a header the browser sends", async () => {
    const { organizationId } = await setUpTestOrganization();
    const stranger: VerifySession = () =>
      Promise.resolve({ userId: "user-stranger", organizationClaim: organizationId });

    const response = await serveLiveSocket(
      upgrade({ [liveCallerHeader]: adminCaller.userId }),
      bindings,
      "clerk",
      stranger,
    );

    expect(response.status).toBe(401);
  });

  it("stays open after the session token expires, and a new socket is refused", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    let tokenValid = true;
    const clerkSession: VerifySession = () =>
      Promise.resolve(
        tokenValid ? { userId: adminCaller.userId, organizationClaim: organizationId } : null,
      );
    const opened = await serveLiveSocket(upgrade(), bindings, "clerk", clerkSession);
    const socket = opened.webSocket;
    expect(opened.status).toBe(101);
    if (!socket) {
      throw new Error("no socket");
    }
    socket.accept();
    const signalled = new Promise<readonly string[]>((resolve) => {
      socket.addEventListener("message", (event) => resolve(liveMessageTopics(event.data)));
    });

    tokenValid = false;
    expectOk(
      await organization.createRoom(adminCaller, {
        officeId: await officeIdOf(organization),
        name: "Box",
      }),
    );

    expect(await signalled).toContain("calendar");
    const again = await serveLiveSocket(upgrade(), bindings, "clerk", clerkSession);
    expect(again.status).toBe(401);
  });
});

async function officeIdOf(
  organization: Awaited<ReturnType<typeof setUpTestOrganization>>["organization"],
) {
  const listed = expectOk(await organization.listOffices(adminCaller));
  return listed.offices[0]!.id;
}
