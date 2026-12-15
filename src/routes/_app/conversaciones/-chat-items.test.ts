import { describe, expect, it } from "vite-plus/test";

import type { InboxMessage } from "#/organization/inbox.ts";

import {
  chatDays,
  chatItems,
  chatRows,
  floatingDay,
  runHolding,
} from "#/routes/_app/conversaciones/-chat-items.ts";
import type { ChatItem } from "#/routes/_app/conversaciones/-chat-items.ts";

function message(id: string, sentAt: number, from: Partial<InboxMessage> = {}): ChatItem {
  return {
    kind: "message",
    at: sentAt,
    message: {
      id,
      direction: "outgoing",
      sentAt,
      type: "text",
      text: id,
      status: "read",
      judgement: null,
      sentBy: null,
      fromPhone: false,
      edited: false,
      deleted: false,
      media: null,
      reaction: null,
      ...from,
    },
  };
}

const patient = { direction: "incoming", status: null } as const;

/** Each row as the ids it holds: a run's items, or a withdrawn reply's line. */
function shape(items: ChatItem[]) {
  return chatRows(items).map((row) =>
    row.kind === "run" ? row.items.map((item) => itemId(item)) : `line ${row.item.reply.id}`,
  );
}

function itemId(item: ChatItem) {
  if (item.kind === "message") {
    return item.message.id;
  }
  return item.kind === "reopen" ? item.reopen.id : item.reply.id;
}

describe("the chat's runs", () => {
  it("keeps a sender's messages in one run and starts another where the sender changes", () => {
    expect(
      shape([
        message("a", 1, patient),
        message("b", 2, patient),
        message("c", 3),
        message("d", 4, patient),
      ]),
    ).toEqual([["a", "b"], ["c"], ["d"]]);
  });

  it("tells apart each member, the practice's phone and the assistant, its templates included", () => {
    expect(
      shape([
        message("assistant", 1),
        message("rita", 2, { sentBy: "Rita Prueba" }),
        message("juan", 3, { sentBy: "Juan Prueba" }),
        message("phone", 4, { fromPhone: true }),
        message("template", 5, { type: "template" }),
        message("reply", 6),
      ]),
    ).toEqual([["assistant"], ["rita"], ["juan"], ["phone"], ["template", "reply"]]);
  });

  it("puts a late reply in its writer's run, in the status it shows, and the queued reopen template apart", () => {
    const sent = message("sent", 1, { sentBy: "Rita Prueba" });
    const late: ChatItem = {
      kind: "lateReply",
      at: 2,
      reply: {
        id: "late",
        writer: "Rita Prueba",
        writtenAt: 2,
        state: "waiting",
        mine: true,
        text: "Te esperamos",
      },
    };
    const reopen: ChatItem = {
      kind: "reopen",
      at: 2,
      reopen: { id: "reopen", queuedAt: 2, text: "Hola" },
    };

    const sentAgain = message("sent again", 2, { sentBy: "Rita Prueba", status: "failed" });
    const failed: ChatItem = {
      ...late,
      reply: { ...late.reply, id: "failed", state: "notDelivered" },
    };

    const lateAgain: ChatItem = { ...late, at: 3, reply: { ...late.reply, id: "late again" } };

    expect(shape([late, lateAgain])).toEqual([["late", "late again"]]);
    expect(shape([sentAgain, failed])).toEqual([["sent again", "failed"]]);
    // A stored message is never queued, so the reopen template shares no run.
    expect(shape([sent, reopen, late])).toEqual([["sent"], ["reopen"], ["late"]]);
  });

  it("starts another run when 5 minutes or more pass between two messages", () => {
    const minute = 60_000;
    expect(
      shape([
        message("a", 0, patient),
        message("b", 4 * minute + 59_999, patient),
        message("c", 9 * minute + 59_999, patient),
        message("d", 10 * minute, { sentBy: "Rita Prueba" }),
        message("e", 15 * minute, { sentBy: "Rita Prueba" }),
      ]),
    ).toEqual([["a", "b"], ["c"], ["d"], ["e"]]);
  });

  it("starts another run where an outgoing message's status changes, since a run shows one", () => {
    const late: ChatItem = {
      kind: "lateReply",
      at: 4,
      reply: {
        id: "late",
        writer: "Rita Prueba",
        writtenAt: 4,
        state: "waiting",
        mine: true,
        text: "Te esperamos",
      },
    };
    expect(
      shape([
        message("a", 1, { sentBy: "Rita Prueba" }),
        message("b", 2, { sentBy: "Rita Prueba" }),
        message("c", 3, { sentBy: "Rita Prueba", status: "delivered" }),
        late,
      ]),
    ).toEqual([["a", "b"], ["c"], ["late"]]);
  });

  it("breaks a run at a withdrawn reply's line", () => {
    expect(
      shape([
        message("before", 1, { sentBy: "Rita Prueba" }),
        { kind: "withdrawn", at: 2, reply: { id: "gone", writer: "Rita Prueba", withdrawnAt: 2 } },
        message("after", 3, { sentBy: "Rita Prueba" }),
      ]),
    ).toEqual([["before"], "line gone", ["after"]]);
  });
});

describe("what the chat shows, in order", () => {
  it("puts the reopen template before the reply queued with it at the same moment", () => {
    const items = chatItems({
      messages: [],
      queuedReopen: { id: "reopen", queuedAt: 5, text: "Hola" },
      lateReplies: [
        {
          id: "late",
          writer: "Rita Prueba",
          writtenAt: 5,
          state: "waiting",
          mine: false,
          text: "Te esperamos",
        },
      ],
      withdrawnReplies: [],
    });

    expect(items.map((item) => item.kind)).toEqual(["reopen", "lateReply"]);
  });
});

describe("the run a link points into", () => {
  it("names the run holding the message, by its first item", () => {
    const rows = chatRows([
      message("a", 1, patient),
      message("b", 2),
      message("c", 3),
      message("d", 4, patient),
    ]);

    expect(runHolding(rows, "c")).toBe("message-b");
    expect(runHolding(rows, "missing")).toBeNull();
  });
});

describe("the chat's days", () => {
  it("starts another run at midnight, even minutes after the same sender's last", () => {
    const days = chatDays(
      [
        message("yesterday", Date.parse("2026-11-10T02:58:00Z"), patient),
        message("today", Date.parse("2026-11-10T03:01:00Z"), patient),
      ],
      Date.parse("2026-11-10T15:00:00Z"),
    );

    expect(days.map((day) => day.rows.length)).toEqual([1, 1]);
  });
});

describe("the day floating over the chat", () => {
  // Noon in Buenos Aires.
  const now = Date.parse("2026-11-10T15:00:00Z");

  it("names the day of the first run in view, not of a later one", () => {
    const days = chatDays(
      [
        message("yesterday", Date.parse("2026-11-09T15:00:00Z"), patient),
        message("today", Date.parse("2026-11-10T13:00:00Z"), patient),
        message("reply", Date.parse("2026-11-10T14:00:00Z")),
      ],
      now,
    );

    expect(floatingDay(days, ["message-yesterday", "message-today"])).toBe("Ayer");
    expect(floatingDay(days, ["message-today", "message-reply"])).toBe("Hoy");
    expect(floatingDay(days, [])).toBeNull();
  });
});
