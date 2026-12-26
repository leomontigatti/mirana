import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { describe, expect, it } from "vite-plus/test";

// `scripts/worktree-port.ts` starts a new worktree's `.env.local` with this file.
describe("worktree.env", () => {
  it("turns WhatsApp and its fake channel on, so a new worktree's server sends with no .env", () => {
    const settings = parseEnv(readFileSync("worktree.env", "utf8"));

    expect(settings.WHATSAPP_FAKE_CHANNEL).toBe("true");
    expect(settings.WHATSAPP_ENABLED).toBe("true");
  });
});
