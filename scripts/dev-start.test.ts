import { describe, expect, it } from "vite-plus/test";

import { waitForServer } from "./dev-start.ts";

const fast = { timeoutMs: 1000, intervalMs: 1 };

describe("waitForServer", () => {
  it("returns up once the server answers, after it refused at first", async () => {
    let calls = 0;
    const answers = async () => ++calls >= 3;

    await expect(waitForServer({ ...fast, answers, exited: () => false })).resolves.toBe("up");
    expect(calls).toBe(3);
  });

  it("returns exited as soon as the server's process ends without answering", async () => {
    let calls = 0;
    const answers = async () => {
      calls++;
      return false;
    };

    await expect(waitForServer({ ...fast, answers, exited: () => calls >= 2 })).resolves.toBe(
      "exited",
    );
    expect(calls).toBe(2);
  });

  it("returns timeout when the server neither answers nor ends", async () => {
    await expect(
      waitForServer({
        timeoutMs: 20,
        intervalMs: 5,
        answers: async () => false,
        exited: () => false,
      }),
    ).resolves.toBe("timeout");
  });
});
