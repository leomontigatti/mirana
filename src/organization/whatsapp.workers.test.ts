import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  addMember,
  addRefusedAdmin,
  adminCaller,
  expectOk,
  fakeChannel,
  fakeMeta,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";

// The object reaches Meta only through underthing's channel, faked over the
// fake Meta: each test reads the requests it received.
vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

let organization: OrganizationStub;

beforeEach(async () => {
  vi.restoreAllMocks();
  fakeMeta.reset();
  ({ organization } = await setUpTestOrganization());
});

describe("the WhatsApp settings", () => {
  it("show no signup, and log it, while the channel does not answer, and show the rest", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(fakeChannel, "signupLaunch").mockRejectedValueOnce(new Error("unreachable"));

    const settings = expectOk(await organization.whatsappSettings(adminCaller));

    expect(settings.signup).toBeNull();
    expect(settings.connection).toMatchObject({ state: "connected" });
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ message: "the channel did not answer the signup's launch" }),
    );
  });

  it("log nothing while the Worker has every setting", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expectOk(await organization.whatsappSettings(adminCaller));

    expect(warn).not.toHaveBeenCalled();
  });

  it("are refused to anyone but a signed-in admin", async () => {
    const callers = [
      await addMember(organization, ["receptionist"]),
      await addMember(organization, ["practitioner"]),
      { userId: "user-stranger" },
      await addRefusedAdmin(organization, "mustChangePassword"),
    ];

    const answers = await Promise.all(
      callers.map(async (caller) => {
        const answer = await organization.whatsappSettings(caller);
        return answer.ok ? "shown" : answer.reason;
      }),
    );
    expect(answers).toEqual(["forbidden", "forbidden", "unauthenticated", "mustChangePassword"]);
  });
});
