import { describe, expect, it } from "vite-plus/test";

import {
  longPauseNote,
  newMessagesMark,
  staffReplyNote,
  withdrawnReplyNote,
} from "../../../src/lib/assistant.ts";

import { findCandidate } from "./candidates.ts";
import { findCase } from "./cases.ts";
import { costOf, turnMessages } from "./turn.ts";

// The turn the model reads must be the one mirana sends it
// (`asTurnMessages`, `src/organization/assistant.ts`): without the mark, the
// prompt's "the patient's new messages, which follow the line" points at nothing.
describe("turnMessages", () => {
  it("puts the patient's new messages after the mark, as the last message", () => {
    const messages = turnMessages(findCase("confirm-and-knee"), ["uno", "dos"]);

    expect(messages.at(-1)).toEqual({ role: "user", content: `${newMessagesMark}\nuno\ndos` });
    expect(messages.slice(0, -1).map((message) => message.role)).toEqual(["assistant"]);
  });

  it("joins a run of one side's messages into one, as WhatsApp shows a burst", () => {
    const messages = turnMessages(
      {
        ...findCase("when"),
        history: [
          { role: "patient", text: "hola" },
          { role: "patient", text: "una consulta" },
          { role: "assistant", text: "Decime" },
        ],
      },
      ["a qué hora era?"],
    );

    expect(messages.map((message) => message.content)).toEqual([
      "hola\nuna consulta",
      "Decime",
      `${newMessagesMark}\na qué hora era?`,
    ]);
  });

  it("puts a pause and a staff reply's notes before their message, and the new messages' pause note after the mark (#393)", () => {
    const messages = turnMessages(
      {
        ...findCase("when"),
        history: [
          { role: "patient", text: "hola" },
          { role: "assistant", text: "Decime", byStaff: true, pauseBefore: true },
        ],
        pauseBefore: true,
      },
      ["a qué hora era?"],
    );

    expect(messages.map((message) => message.content)).toEqual([
      "hola",
      `${longPauseNote}\n${staffReplyNote}\nDecime`,
      `${newMessagesMark}\n${longPauseNote}\na qué hora era?`,
    ]);
  });

  it("puts the withdrawn-reply note after the reopen template it follows, as mirana does", () => {
    const messages = turnMessages(
      {
        ...findCase("when"),
        history: [
          { role: "patient", text: "hola" },
          { role: "assistant", text: "Tenemos una respuesta", pauseBefore: true, withdrawn: true },
        ],
      },
      ["sí, decime"],
    );

    expect(messages.map((message) => message.content)).toEqual([
      "hola",
      `${longPauseNote}\nTenemos una respuesta\n${withdrawnReplyNote}`,
      `${newMessagesMark}\nsí, decime`,
    ]);
  });
});

describe("costOf", () => {
  it("charges cached input at the candidate's cached rate", () => {
    // glm-5.3: 1.4 per million input, 0.26 cached, 4.4 output.
    const cost = costOf(findCandidate("glm-5.3"), {
      input: 1_000_000,
      cachedInput: 600_000,
      cacheWrite: 0,
      output: 100_000,
    });

    expect(cost).toBeCloseTo((400_000 * 1.4 + 600_000 * 0.26 + 100_000 * 4.4) / 1_000_000);
  });

  it("charges cached input at the full rate when the candidate has no cached rate", () => {
    const cost = costOf(findCandidate("gpt-oss-120b"), {
      input: 1_000_000,
      cachedInput: 600_000,
      cacheWrite: 0,
      output: 0,
    });

    expect(cost).toBeCloseTo(0.35);
  });

  it("charges input written to the cache at the candidate's cache write rate", () => {
    // claude-haiku-5-5: 0.1 per million input, 0.01 read from the cache, 0.125 written to it, 0.5 output.
    const cost = costOf(findCandidate("claude-haiku-5-5"), {
      input: 1_000_000,
      cachedInput: 500_000,
      cacheWrite: 300_000,
      output: 100_000,
    });

    expect(cost).toBeCloseTo(
      (200_000 * 0.1 + 500_000 * 0.01 + 300_000 * 0.125 + 100_000 * 0.5) / 1_000_000,
    );
  });
});
