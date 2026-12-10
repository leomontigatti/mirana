import { runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { whatsappUserId } from "#/lib/audit-fields.ts";
import {
  adminCaller,
  auditEntriesFor,
  afterTheWait,
  expectOk,
  fakeMeta,
  patientWrites,
  scriptedModel,
  setUpBookingWorld,
} from "#/organization/organization.test-support.ts";
import {
  echoedText,
  editedText,
  incomingText,
  revoked,
  whatsappUser,
} from "#/test-support/channel.ts";

// A message edited or deleted on WhatsApp (ADR-0020 § The patient's edits and
// deletions): the conversation shows it as WhatsApp does, its first words stay
// in the audit log only, and an edit or deletion the business makes on the
// practice's phone holds the conversation as a reply typed there does. Meta is
// faked at its HTTP boundary and the model scripted at its port.

vi.mock(import("#/organization/graph-api.ts"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    whatsappCloudFor: (connection) => actual.whatsappCloudFor(connection, fakeMeta.fetch),
    metaSignupFor: () => actual.metaSignupFor(fakeMeta.signupSettings, fakeMeta.fetch),
    configuredWhatsappSettings: () => fakeMeta.settings,
  };
});

vi.mock(import("#/organization/assistant-model.ts"), async (original) => ({
  ...(await original()),
  assistantModelFor: () => scriptedModel,
}));

const martinaPhone = "+5491155550000";
const martina = whatsappUser(martinaPhone);
const hour = 60 * 60_000;

let world: Awaited<ReturnType<typeof setUpBookingWorld>>;

function writes(text: string) {
  return patientWrites(world.organization, text, martinaPhone);
}

function turn() {
  return afterTheWait(world.organization);
}

function judged(reply = "") {
  scriptedModel.script((one) => {
    one.call("judge_messages", { healthQuestion: false, emergency: false });
    return reply;
  });
}

/** Martina's conversation as an admin reads it. */
async function read() {
  const listed = expectOk(await world.organization.listConversations(adminCaller, {}));
  const conversationId = listed.conversations.find((one) => one.phone === martinaPhone)!.id;
  return expectOk(await world.organization.readConversation(adminCaller, { conversationId }));
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2098-12-01T12:00:00Z"));
  fakeMeta.reset();
  scriptedModel.reset();
  world = await setUpBookingWorld();
  await world.addPatient("Martina", martinaPhone);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a message the patient edits", () => {
  it("shows the new words, marked edited, and records the first ones in the audit log", async () => {
    const sent = await writes("el lunes puedo");
    judged();
    await turn();

    await world.organization.deliverChannelEvents([editedText(sent, "el martes puedo", martina)]);

    const shown = (await read()).messages.at(-1)!;
    expect(shown).toMatchObject({ text: "el martes puedo", edited: true, deleted: false });
    expect(await auditEntriesFor(world.organization, shown.id)).toMatchObject([
      {
        userId: whatsappUserId,
        action: "update",
        entityType: "whatsappMessage",
        patientId: null,
        before: { text: "el lunes puedo" },
        after: { text: "el martes puedo" },
      },
    ]);
  });

  it("is what the turn reads when it comes before the turn runs", async () => {
    const sent = await writes("sí");
    await world.organization.deliverChannelEvents([editedText(sent, "no", martina)]);
    judged();

    await turn();

    expect(scriptedModel.turns[0]!.messages.at(-1)!.content).toContain("no");
    expect(scriptedModel.turns[0]!.messages.at(-1)!.content).not.toContain("sí");
  });

  it("starts no turn once its turn ran", async () => {
    const sent = await writes("sí");
    judged();
    await turn();

    await world.organization.deliverChannelEvents([editedText(sent, "no", martina)]);
    await turn();

    expect(scriptedModel.turns).toHaveLength(1);
  });

  it("keeps the latest edit when an earlier one arrives late", async () => {
    const sent = await writes("el lunes puedo");
    await world.organization.deliverChannelEvents([
      editedText(sent, "el miércoles puedo", martina, { at: Date.now() + 2_000 }),
    ]);

    await world.organization.deliverChannelEvents([
      editedText(sent, "el martes puedo", martina, { at: Date.now() + 1_000 }),
    ]);

    expect((await read()).messages.at(-1)).toMatchObject({ text: "el miércoles puedo" });
  });

  it("shows the later of two edits Meta stamps in the same second", async () => {
    const sent = await writes("el lunes puedo");
    const at = Date.now();

    await world.organization.deliverChannelEvents([
      editedText(sent, "el martes puedo", martina, { at }),
      editedText(sent, "el miércoles puedo", martina, { at }),
    ]);

    expect((await read()).messages.at(-1)).toMatchObject({ text: "el miércoles puedo" });
  });

  it("keeps the later of two edits in the same second when Meta delivers the earlier again", async () => {
    const sent = await writes("el lunes puedo");
    const at = Date.now();
    const earlier = editedText(sent, "el martes puedo", martina, { at });
    await world.organization.deliverChannelEvents([
      earlier,
      editedText(sent, "el miércoles puedo", martina, { at }),
    ]);

    await world.organization.deliverChannelEvents([earlier]);

    expect((await read()).messages.at(-1)).toMatchObject({ text: "el miércoles puedo" });
  });

  it("applies an edit that came before its message in the order Meta made them", async () => {
    await writes("hola");
    const at = Date.now();
    const message = incomingText("wamid.antes", "el lunes puedo", martina, at);
    await world.organization.deliverChannelEvents([
      editedText(message.whatsappId, "el martes puedo", martina, { at }),
    ]);

    await world.organization.deliverChannelEvents([
      message,
      editedText(message.whatsappId, "el miércoles puedo", martina, { at: at + 1_000 }),
    ]);

    expect((await read()).messages.at(-1)).toMatchObject({ text: "el miércoles puedo" });
  });

  it("changes nothing when mirana does not have the message", async () => {
    await writes("hola");

    await world.organization.deliverChannelEvents([
      editedText("wamid.desconocido", "chau", martina),
      revoked("wamid.desconocido", martina),
    ]);

    expect((await read()).messages.map((one) => one.text)).toEqual(["hola"]);
  });
});

describe("a message the patient deletes", () => {
  it("shows as deleted, with no words", async () => {
    const sent = await writes("mi DNI es 30111222");
    judged();
    await turn();

    await world.organization.deliverChannelEvents([revoked(sent, martina)]);

    expect((await read()).messages.at(-1)).toMatchObject({ text: null, deleted: true });
  });

  it("drops out of the turn it was waiting for", async () => {
    await writes("hola");
    const sent = await writes("me equivoqué de chat");
    await world.organization.deliverChannelEvents([revoked(sent, martina)]);
    judged();

    await turn();

    const read = scriptedModel.turns[0]!.messages.at(-1)!.content;
    expect(read).toContain("hola");
    expect(read).not.toContain("me equivoqué de chat");
  });

  it("is not in the conversation the next turn reads", async () => {
    const sent = await writes("me equivoqué de chat");
    judged();
    await turn();
    const before = scriptedModel.turns[0]!.messages.length;
    await world.organization.deliverChannelEvents([revoked(sent, martina)]);

    await writes("hola");
    judged();
    await turn();

    expect(scriptedModel.turns[1]!.messages).toHaveLength(before);
    expect(JSON.stringify(scriptedModel.turns[1]!.messages)).not.toContain("equivoqué");
  });

  it("leaves the turn reading it to go on, as nobody answered it", async () => {
    const sent = await writes("sí, confirmo");
    let answering!: () => void;
    let release!: () => void;
    const inTurn = new Promise<void>((resolve) => {
      answering = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    scriptedModel.script(async (one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      answering();
      await released;
      return "Listo, quedó confirmado.";
    });
    const ran = turn();
    await runInDurableObject(world.organization, () => inTurn);

    await world.organization.deliverChannelEvents([revoked(sent, martina)]);
    release();
    await ran;

    expect(fakeMeta.textsSent().map((one) => one.text)).toEqual(["Listo, quedó confirmado."]);
  });

  it("is deleted though Meta delivers the deletion before the message", async () => {
    await writes("hola");
    judged();
    await turn();
    const message = incomingText("wamid.antes", "me equivoqué de chat", martina, Date.now());

    await world.organization.deliverChannelEvents([revoked(message.whatsappId, martina)]);
    await world.organization.deliverChannelEvents([message]);
    await turn();

    expect((await read()).messages.at(-1)).toMatchObject({ text: null, deleted: true });
    expect(scriptedModel.turns).toHaveLength(1);
  });

  it("starts no turn when it was the only message waiting", async () => {
    const sent = await writes("me equivoqué de chat");
    await world.organization.deliverChannelEvents([revoked(sent, martina)]);

    await turn();

    expect(scriptedModel.turns).toHaveLength(0);
    expect(fakeMeta.textsSent()).toEqual([]);
  });
});

describe("an edit or deletion the business makes on the practice's phone", () => {
  it("updates the reply typed there and runs the phone's hold again from it", async () => {
    await writes("hola");
    judged();
    await turn();
    const typedAt = Date.now() - 3 * hour;
    const echo = echoedText("wamid.del-telefono", "Mañana a las 10.", martina, typedAt);
    await world.organization.deliverChannelEvents([echo]);

    const editedAt = Date.now() - hour;
    await world.organization.deliverChannelEvents([
      editedText(echo.whatsappId, "Mañana a las 11.", martina, { byBusiness: true, at: editedAt }),
    ]);

    const conversation = await read();
    expect(conversation.messages.find((one) => one.fromPhone)).toMatchObject({
      text: "Mañana a las 11.",
      fromPhone: true,
      edited: true,
    });
    expect(conversation.hold).toMatchObject({ fromPhone: true, heldUntil: editedAt + 4 * hour });
  });

  it("holds the conversation for the phone when it deletes a message", async () => {
    await writes("hola");
    const echo = echoedText(
      "wamid.del-telefono",
      "Perdón, otro chat.",
      martina,
      Date.now() - 5 * hour,
    );
    await world.organization.deliverChannelEvents([echo]);
    expect((await read()).hold).toBeNull();

    await world.organization.deliverChannelEvents([
      revoked(echo.whatsappId, martina, { byBusiness: true, at: Date.now() - 2 * hour }),
    ]);

    expect((await read()).hold).toMatchObject({
      fromPhone: true,
      heldUntil: Date.now() + 2 * hour,
    });
  });
});
