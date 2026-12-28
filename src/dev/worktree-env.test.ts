import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { describe, expect, it } from "vite-plus/test";

import { fakesChannel } from "#/dev/fake-channel.ts";
import { whatsappSwitchedOn } from "#/lib/whatsapp-switch.ts";

// `scripts/worktree-port.ts` starts a new worktree's `.env.local` with this file.
describe("worktree.env", () => {
  // Catches a setting renamed or read another way in the Worker and not in the
  // file, which leaves a new worktree's server with WhatsApp off.
  it("turns on WhatsApp and its fake channel, as the Worker reads them", () => {
    const settings = parseEnv(readFileSync("worktree.env", "utf8"));

    expect(whatsappSwitchedOn(settings)).toBe(true);
    expect(fakesChannel(settings)).toBe(true);
  });
});
