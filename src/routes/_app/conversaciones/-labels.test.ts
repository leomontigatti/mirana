import { describe, expect, it } from "vite-plus/test";

import {
  byDay,
  conversationName,
  dayLabel,
  holdLabel,
  mediaAction,
  messageClock,
  clinicSender,
  messageText,
  namedByHeader,
  ownWords,
  registeredName,
  rowTime,
  sendsSuggestion,
  stillSuggested,
  suggestedReply,
  takenFrom,
  windowLeft,
  windowOpenAt,
} from "#/routes/_app/conversaciones/-labels.ts";

describe("who a conversation is with", () => {
  it("names every patient the number stands for", () => {
    const patients = [
      { id: "1", name: "Martina Paz" },
      { id: "2", name: "Bruno Paz" },
    ];

    expect(conversationName({ phone: "+5493515551234", username: null, patients })).toBe(
      "Martina Paz, Bruno Paz",
    );
  });

  it("falls back to the number, as one reads it, when it stands for no patient", () => {
    expect(conversationName({ phone: "+5493515551234", username: null, patients: [] })).toBe(
      "351 555-1234",
    );
  });

  it("says a user Meta gave no number of has none, by their username when Meta gave one", () => {
    expect(conversationName({ phone: null, username: "martina.paz", patients: [] })).toBe(
      "martina.paz (sin número)",
    );
    expect(conversationName({ phone: null, username: null, patients: [] })).toBe("Sin número");
  });

  it("names no one in the list's contact when the number stands for no patient", () => {
    expect(registeredName({ patients: [] })).toBeNull();
    expect(registeredName({ patients: [{ id: "1", name: "Martina Paz" }] })).toBe("Martina Paz");
  });
});

describe("an opt-out's patient, in the chat", () => {
  const martina = { id: "1", name: "Martina Paz" };
  const bruno = { id: "2", name: "Bruno Paz" };

  it("goes unnamed when the header names that patient alone", () => {
    expect(namedByHeader({ patients: [martina] }, martina.id)).toBe(true);
  });

  it("is named when the header names others too, even with only them held", () => {
    expect(namedByHeader({ patients: [martina, bruno] }, martina.id)).toBe(false);
    expect(namedByHeader({ patients: [bruno] }, martina.id)).toBe(false);
  });
});

describe("a message's text", () => {
  it("shows the words of a message the assistant has not judged yet", () => {
    const unjudged = {
      id: "1",
      direction: "incoming",
      sentAt: 0,
      type: "text",
      text: "me duele la muela",
      status: null,
      judgement: null,
      sentBy: null,
      fromPhone: false,
      edited: false,
      deleted: false,
      media: null,
      reaction: null,
    } as const;

    expect(messageText(unjudged)).toBe("me duele la muela");
  });

  it("says a message deleted on WhatsApp was deleted, rather than naming its kind", () => {
    const deleted = {
      id: "1",
      direction: "incoming",
      sentAt: 0,
      type: "image",
      text: null,
      status: null,
      judgement: "notForPractitioner",
      sentBy: null,
      fromPhone: false,
      edited: false,
      deleted: true,
      media: null,
      reaction: null,
    } as const;

    expect(messageText(deleted)).toBe("Mensaje eliminado");
  });

  it("names a message with no words by its kind, such as a photo", () => {
    const photo = {
      id: "1",
      direction: "incoming",
      sentAt: 0,
      type: "image",
      text: null,
      status: null,
      judgement: "notForPractitioner",
      sentBy: null,
      fromPhone: false,
      edited: false,
      deleted: false,
      media: null,
      reaction: null,
    } as const;

    expect(messageText(photo)).toBe("Foto");
    expect(messageText({ ...photo, type: "document" })).toBe("Archivo");
    expect(messageText({ ...photo, type: "sticker" })).toBe("Mensaje sin texto (sticker)");
  });

  it("names a file by the name the patient gave it", () => {
    const file = {
      id: "1",
      direction: "incoming",
      sentAt: 0,
      type: "document",
      text: null,
      status: null,
      judgement: "notForPractitioner",
      sentBy: null,
      fromPhone: false,
      edited: false,
      deleted: false,
      media: { kind: "document", filename: "Radiografía.pdf", availableUntil: 1 },
      reaction: null,
    } as const;

    expect(messageText(file)).toBe("Archivo: Radiografía.pdf");
    expect(messageText({ ...file, media: { ...file.media, filename: null } })).toBe("Archivo");
  });

  it("says a reaction to a message the inbox does not hold is one, with its emoji, or that it was taken back", () => {
    const reaction = {
      id: "1",
      direction: "incoming",
      sentAt: 0,
      type: "reaction",
      text: "👍",
      status: null,
      judgement: "notForPractitioner",
      sentBy: null,
      fromPhone: false,
      edited: false,
      deleted: false,
      media: null,
      reaction: null,
    } as const;

    expect(messageText(reaction)).toBe("Reaccionó con 👍 a un mensaje anterior");
    expect(messageText({ ...reaction, text: "" })).toBe("Quitó una reacción a un mensaje anterior");
  });

  it("marks a voice note's transcript, and says when it has none", () => {
    const voiceNote = {
      id: "1",
      direction: "incoming",
      sentAt: 0,
      type: "audio",
      text: "quiero cancelar el turno",
      status: null,
      judgement: "notForPractitioner",
      sentBy: null,
      fromPhone: false,
      edited: false,
      deleted: false,
      media: null,
      reaction: null,
    } as const;

    expect(messageText(voiceNote)).toBe("Nota de voz: quiero cancelar el turno");
    expect(messageText({ ...voiceNote, text: "" })).toBe("Nota de voz que no se pudo entender");
    expect(messageText({ ...voiceNote, text: null })).toBe("Nota de voz sin transcribir");
  });
});

describe("opening a patient's media", () => {
  const availableUntil = Date.parse("2026-11-17T15:00:00Z");

  it("offers each kind of media its own button while Meta has it", () => {
    const before = availableUntil - 1;

    expect(mediaAction({ kind: "audio", filename: null, availableUntil }, before)).toBe("Escuchar");
    expect(mediaAction({ kind: "image", filename: null, availableUntil }, before)).toBe("Ver foto");
    expect(mediaAction({ kind: "video", filename: null, availableUntil }, before)).toBe(
      "Ver video",
    );
    expect(mediaAction({ kind: "document", filename: null, availableUntil }, before)).toBe(
      "Abrir archivo",
    );
  });

  it("offers none once Meta deleted it", () => {
    expect(
      mediaAction({ kind: "image", filename: null, availableUntil }, availableUntil),
    ).toBeNull();
  });
});

describe("the words beside a patient's media", () => {
  const photo = {
    id: "1",
    direction: "incoming",
    sentAt: 0,
    type: "image",
    text: null,
    status: null,
    judgement: null,
    sentBy: null,
    fromPhone: false,
    edited: false,
    deleted: false,
    media: { kind: "image", filename: null, availableUntil: 10 },
    reaction: null,
  } as const;

  it("are none beside a photo that can be opened, and its kind once Meta deleted it", () => {
    expect(ownWords(photo, 5)).toBeNull();
    expect(ownWords(photo, 10)).toBe("Foto");
  });

  it("are a caption, a file's too, or a voice note's transcript", () => {
    const file = {
      ...photo,
      type: "document",
      text: "¿está bien esto?",
      media: { kind: "document", filename: "estudio.pdf", availableUntil: 10 },
    } as const;

    expect(ownWords({ ...photo, text: "la radiografía" }, 5)).toBe("la radiografía");
    expect(ownWords(file, 5)).toBe("¿está bien esto?");
    expect(ownWords(file, 10)).toBe("Archivo: estudio.pdf\n¿está bien esto?");
    expect(ownWords({ ...photo, type: "audio", text: "hola" }, 5)).toBe("Nota de voz: hola");
  });
});

describe("when a list's row says its last message was", () => {
  const now = Date.parse("2026-11-10T15:00:00Z");

  it("is the hour today, the day within the week, and else the date", () => {
    expect(rowTime(Date.parse("2026-11-10T12:05:00Z"), now)).toBe("09:05");
    expect(rowTime(Date.parse("2026-11-09T12:05:00Z"), now)).toBe("Ayer");
    expect(rowTime(Date.parse("2026-11-05T12:05:00Z"), now)).toBe("Jueves");
    expect(rowTime(Date.parse("2026-11-03T12:05:00Z"), now)).toBe("03/11/2026");
  });
});

describe("who wrote a message", () => {
  const reply = {
    id: "1",
    direction: "outgoing",
    sentAt: 0,
    type: "text",
    text: "Hola",
    status: "sent",
    judgement: null,
    sentBy: null,
    fromPhone: false,
    edited: false,
    deleted: false,
    media: null,
    reaction: null,
  } as const;

  it("names no one for the patient's own messages, which sit on their side of the chat", () => {
    expect(clinicSender({ ...reply, direction: "incoming", status: null })).toBeNull();
  });

  it("names the member who replied from the inbox, and the assistant otherwise, templates included", () => {
    expect(clinicSender({ ...reply, sentBy: "Rita Paz" })).toEqual({
      kind: "member",
      name: "Rita Paz",
    });
    expect(clinicSender(reply)).toEqual({ kind: "assistant", name: "Asistente" });
    expect(clinicSender({ ...reply, type: "template" })).toEqual({
      kind: "assistant",
      name: "Asistente",
    });
  });

  it("names WhatsApp for a reply staff typed in the practice's WhatsApp app, not the assistant", () => {
    expect(clinicSender({ ...reply, fromPhone: true })).toEqual({
      kind: "phone",
      name: "Desde WhatsApp",
    });
  });
});

describe("who answers the conversation", () => {
  const hold = { holder: "Rita Paz", fromPhone: false, heldUntil: 0, mine: false };

  it("names the member holding it, the practice's WhatsApp app, or the assistant", () => {
    expect(holdLabel(hold)).toBe("Tomada por Rita Paz");
    expect(holdLabel({ ...hold, holder: null, fromPhone: true })).toBe("Respondida desde WhatsApp");
    expect(holdLabel(null)).toBe("Asistente");
  });
});

describe("whom a reply takes the conversation from", () => {
  const hold = { holder: "Rita Paz", fromPhone: false, heldUntil: 0, mine: false };

  it("names another member holding it, or the practice's phone", () => {
    expect(takenFrom(hold)).toBe("Rita Paz");
    expect(takenFrom({ ...hold, holder: null, fromPhone: true })).toBe(
      "el teléfono del consultorio",
    );
  });

  it("names nobody while the assistant or the reader holds it", () => {
    expect(takenFrom(null)).toBeNull();
    expect(takenFrom({ ...hold, mine: true })).toBeNull();
  });
});

describe("the reply the box suggests", () => {
  const handoff = { id: "a", heldReply: null, mayUseHeldReply: true };

  it("is the first held reply the reader may send, by its handoff, never one they may not", () => {
    expect(
      suggestedReply([
        handoff,
        { id: "b", heldReply: "Te esperamos el jueves.", mayUseHeldReply: false },
        { id: "c", heldReply: "Te esperamos el jueves.", mayUseHeldReply: true },
        { id: "d", heldReply: "Te llamamos mañana.", mayUseHeldReply: true },
      ]),
    ).toEqual({ handoffId: "c", text: "Te esperamos el jueves." });
    expect(suggestedReply([handoff])).toBeNull();
  });

  it("is what was sent when the text differs from it only by spaces around it, as the server trims", () => {
    expect(sendsSuggestion(" Te esperamos el jueves. \n", "Te esperamos el jueves.")).toBe(true);
    expect(sendsSuggestion("Te esperamos el viernes.", "Te esperamos el jueves.")).toBe(false);
  });

  it("is offered again once its handoff holds a reply other than the ones sent", () => {
    const thursday = { handoffId: "c", text: "Te esperamos el jueves." };
    const friday = { handoffId: "c", text: "Te esperamos el viernes." };
    expect(stillSuggested(thursday, [thursday])).toBeNull();
    expect(stillSuggested(friday, [thursday])).toEqual(friday);
    expect(stillSuggested({ ...thursday, handoffId: "d" }, [thursday])).toEqual({
      ...thursday,
      handoffId: "d",
    });
    expect(stillSuggested(thursday, [thursday, friday])).toBeNull();
    expect(stillSuggested(null, [thursday])).toBeNull();
    expect(stillSuggested(thursday, [])).toEqual(thursday);
  });
});

describe("how long the window stays open", () => {
  const now = Date.parse("2026-11-10T15:00:00Z");

  it("counts whole hours and minutes left, the last minute's seconds dropped", () => {
    expect(windowLeft(now + (20 * 60 + 14) * 60_000 + 59_000, now)).toBe("Quedan 20h 14m");
    expect(windowLeft(now + 45 * 60_000, now)).toBe("Quedan 0h 45m");
  });

  it("says none is left once it closed, never a negative time", () => {
    expect(windowLeft(now - 60_000, now)).toBe("Quedan 0h 0m");
  });

  it("is closed once its close passed, though the page read it open", () => {
    expect(windowOpenAt({ open: true, closesAt: now + 60_000 }, now)).toBe(true);
    expect(windowOpenAt({ open: true, closesAt: now }, now)).toBe(false);
    expect(windowOpenAt({ open: false, closesAt: null }, now)).toBe(false);
  });
});

describe("the chat's days", () => {
  // Noon in Buenos Aires, where every office starts.
  const now = Date.parse("2026-11-10T15:00:00Z");

  it("names today and yesterday, and a day a week back or more by its weekday and date, since today has its weekday", () => {
    expect(dayLabel(Date.parse("2026-11-10T12:00:00Z"), now)).toBe("Hoy");
    expect(dayLabel(Date.parse("2026-11-09T12:00:00Z"), now)).toBe("Ayer");
    expect(dayLabel(Date.parse("2026-11-03T12:00:00Z"), now)).toBe("Martes 3 de noviembre");
  });

  it("names a day of the last week by its weekday alone", () => {
    expect(dayLabel(Date.parse("2026-11-08T12:00:00Z"), now)).toBe("Domingo");
    expect(dayLabel(Date.parse("2026-11-04T12:00:00Z"), now)).toBe("Miércoles");
  });

  it("adds the year to a day of another year", () => {
    expect(dayLabel(Date.parse("2025-11-03T12:00:00Z"), now)).toBe("Lunes 3 de noviembre de 2025");
  });

  it("counts days in the practice's zone, not in UTC", () => {
    // 23:00 on the 9th in Buenos Aires, already the 10th in UTC.
    expect(dayLabel(Date.parse("2026-11-10T02:00:00Z"), now)).toBe("Ayer");
    expect(messageClock(Date.parse("2026-11-10T02:00:00Z"))).toBe("23:00");
  });

  it("finds yesterday in the practice's zone when the browser's zone changes its clocks", () => {
    const browserZone = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      // 23:30 on March 8 in Buenos Aires, hours after New York moved its clocks forward.
      const lateOnTheEighth = Date.parse("2026-03-09T02:30:00Z");

      expect(dayLabel(Date.parse("2026-03-07T15:00:00Z"), lateOnTheEighth)).toBe("Ayer");
    } finally {
      // Assigning `undefined` would store the string "undefined".
      if (browserZone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = browserZone;
      }
    }
  });

  it("groups the messages by the day they were sent, keeping their order", () => {
    const sent = [
      Date.parse("2026-11-09T12:00:00Z"),
      Date.parse("2026-11-09T20:00:00Z"),
      Date.parse("2026-11-10T12:00:00Z"),
    ];

    expect(byDay(sent, (at) => at, now)).toEqual([
      { label: "Ayer", items: [sent[0], sent[1]] },
      { label: "Hoy", items: [sent[2]] },
    ]);
  });
});
