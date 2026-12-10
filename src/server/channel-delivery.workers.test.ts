import type { ChannelEvent, RejectedElement } from "@underthing/contract";
import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { inStorage, setUpTestOrganization } from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import { rejectedWebhookEvent } from "#/organization/webhook-schema.ts";
import { conversation, whatsappMessage } from "#/organization/whatsapp-schema.ts";
import { deliverWhatsappEvents } from "#/server/channel-delivery.ts";
import { deliveryTo, incomingText, whatsappUser } from "#/test-support/channel.ts";

function storedMessages(organization: OrganizationStub) {
  return inStorage(organization, (database) =>
    database
      .select({
        whatsappId: whatsappMessage.whatsappId,
        text: whatsappMessage.text,
        phone: conversation.phone,
      })
      .from(whatsappMessage)
      .innerJoin(conversation, eq(conversation.id, whatsappMessage.conversationId))
      .all(),
  );
}

function keptRejected(organization: OrganizationStub) {
  return inStorage(organization, (database) =>
    database
      .select({ key: rejectedWebhookEvent.key, issues: rejectedWebhookEvent.issues })
      .from(rejectedWebhookEvent)
      .all(),
  );
}

const rejectedElement: RejectedElement = {
  kind: "rejected",
  key: "3f1c",
  field: "messages",
  element: JSON.stringify({ id: "wamid.unreadable" }),
  issues: ["timestamp"],
};

/** An event of a kind a later contract version adds, which this one's types do not know. */
const aKindFromALaterContract: ChannelEvent = JSON.parse('{"kind":"aKindFromALaterContract"}');

describe("the channel's delivery of an organization's events", () => {
  it("stores a message in the conversation of the phone it came from", async () => {
    const { organizationId, organization } = await setUpTestOrganization();

    const result = await deliverWhatsappEvents(
      env,
      deliveryTo(organizationId, [incomingText("wamid.hola", "Hola, quería confirmar el turno")]),
    );

    expect(result).toEqual({ ok: true });
    expect(await storedMessages(organization)).toEqual([
      {
        whatsappId: "wamid.hola",
        text: "Hola, quería confirmar el turno",
        phone: "+5493514440000",
      },
    ]);
  });

  it("keeps a message and an unreadable element once when the same delivery comes twice", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    const delivery = deliveryTo(organizationId, [
      incomingText("wamid.hola", "Hola"),
      rejectedElement,
    ]);

    await deliverWhatsappEvents(env, delivery);
    const again = await deliverWhatsappEvents(env, delivery);

    expect(again).toEqual({ ok: true });
    expect(await storedMessages(organization)).toHaveLength(1);
    expect(await keptRejected(organization)).toEqual([{ key: "3f1c", issues: ["timestamp"] }]);
  });

  it("keeps sealed, and in no conversation, a message from a user Meta named by no phone", async () => {
    const { organizationId, organization } = await setUpTestOrganization();

    await deliverWhatsappEvents(
      env,
      deliveryTo(organizationId, [
        incomingText("wamid.sin-numero", "Hola", whatsappUser(null, "AR.12345")),
      ]),
    );

    expect(await storedMessages(organization)).toEqual([]);
    expect(await keptRejected(organization)).toEqual([
      { key: "phoneless:wamid.sin-numero", issues: ["from.phone"] },
    ]);
  });

  it("stores nothing of the chat history, the contacts or a kind it does not know", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    const user = whatsappUser("+5493514440000");

    const result = await deliverWhatsappEvents(
      env,
      deliveryTo(organizationId, [
        {
          kind: "history",
          phase: 1,
          chunkOrder: 1,
          progress: 100,
          threads: [
            {
              user,
              messages: [
                {
                  whatsappId: "wamid.viejo",
                  fromBusiness: false,
                  sentAt: Date.UTC(2098, 11, 1),
                  status: "read",
                  type: "text",
                  text: "Me duele la muela",
                  payload: "{}",
                },
              ],
            },
          ],
        },
        { kind: "historyDeclined" },
        {
          kind: "contact",
          action: "add",
          user,
          fullName: "Marta Quiroga",
          firstName: "Marta",
          at: Date.UTC(2099, 0, 5),
        },
        aKindFromALaterContract,
      ]),
    );

    expect(result).toEqual({ ok: true });
    expect(await storedMessages(organization)).toEqual([]);
    expect(await keptRejected(organization)).toEqual([]);
  });

  it("refuses a customer no organization was set up for, so the channel sends it again", async () => {
    const result = await deliverWhatsappEvents(
      env,
      deliveryTo(crypto.randomUUID(), [incomingText("wamid.hola", "Hola")]),
    );

    expect(result).toEqual({ ok: false, reason: "notSetUp" });
  });

  it("refuses a delivery in another contract version, storing nothing", async () => {
    const { organizationId, organization } = await setUpTestOrganization();

    const result = await deliverWhatsappEvents(env, {
      ...deliveryTo(organizationId, [incomingText("wamid.hola", "Hola")]),
      contractVersion: JSON.parse("2"),
    });

    expect(result).toEqual({ ok: false, reason: "contractVersion" });
    expect(await storedMessages(organization)).toEqual([]);
  });
});
