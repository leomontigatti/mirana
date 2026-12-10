import type { ChannelEvent, RejectedElement } from "@underthing/contract";
import { createExecutionContext, env } from "cloudflare:test";
import { describe, expect, it } from "vite-plus/test";

import {
  adminCaller,
  expectOk,
  inStorage,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import { rejectedWebhookEvent } from "#/organization/webhook-schema.ts";
import { WhatsappChannelProduct, deliverWhatsappEvents } from "#/server/channel-delivery.ts";
import { deliveryTo, incomingText, whatsappUser } from "#/server/channel-delivery.test-support.ts";

/** Each conversation's phone and its messages' words, as the inbox lists and reads them. */
async function inbox(organization: OrganizationStub) {
  const listed = expectOk(await organization.listConversations(adminCaller, {}));
  return Promise.all(
    listed.conversations.map(async ({ id, phone }) => ({
      phone,
      texts: expectOk(
        await organization.readConversation(adminCaller, { conversationId: id }),
      ).messages.map((message) => message.text),
    })),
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
  it("stores a message in the conversation of the phone it came from, through the Worker's entrypoint", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    const product = new WhatsappChannelProduct(createExecutionContext(), env);

    const result = await product.deliverWhatsappEvents(
      deliveryTo(organizationId, [incomingText("wamid.hola", "Hola, quería confirmar el turno")]),
    );

    expect(result).toEqual({ ok: true });
    expect(await inbox(organization)).toEqual([
      { phone: "+5493514440000", texts: ["Hola, quería confirmar el turno"] },
    ]);
  });

  it("keeps a message's WhatsApp id, which a later reaction to it names", async () => {
    const { organizationId, organization } = await setUpTestOrganization();
    const reaction = {
      ...incomingText("wamid.reaccion", "👍"),
      type: "reaction",
      reactsTo: "wamid.hola",
    };

    await deliverWhatsappEvents(
      env,
      deliveryTo(organizationId, [incomingText("wamid.hola", "Hola")]),
    );
    await deliverWhatsappEvents(env, deliveryTo(organizationId, [reaction]));

    const [listed] = expectOk(await organization.listConversations(adminCaller, {})).conversations;
    const read = expectOk(
      await organization.readConversation(adminCaller, { conversationId: listed!.id }),
    );
    expect(read.messages).toMatchObject([{ text: "Hola", reaction: "👍" }]);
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
    expect(await inbox(organization)).toEqual([{ phone: "+5493514440000", texts: ["Hola"] }]);
    expect(await keptRejected(organization)).toEqual([{ key: "3f1c", issues: ["timestamp"] }]);
  });

  it("sets aside a message from a user Meta named by no phone, opening no conversation", async () => {
    const { organizationId, organization } = await setUpTestOrganization();

    await deliverWhatsappEvents(
      env,
      deliveryTo(organizationId, [
        incomingText("wamid.sin-numero", "Hola", whatsappUser(null, "AR.12345")),
      ]),
    );

    expect(await inbox(organization)).toEqual([]);
    expect(await keptRejected(organization)).toEqual([
      { key: "phoneless:wamid.sin-numero", issues: ["from.phone"] },
    ]);
  });

  it("stores nothing of the chat history or the contacts, readable or not, nor of a kind it does not know", async () => {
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
        { ...rejectedElement, key: "history-chunk", field: "history" },
        { ...rejectedElement, key: "contact", field: "smb_app_state_sync" },
      ]),
    );

    expect(result).toEqual({ ok: true });
    expect(await inbox(organization)).toEqual([]);
    expect(await keptRejected(organization)).toEqual([]);
  });

  it("refuses a customer no organization was set up for", async () => {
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
    expect(await inbox(organization)).toEqual([]);
  });
});
