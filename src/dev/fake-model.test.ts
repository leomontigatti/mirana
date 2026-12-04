import { describe, expect, it } from "vite-plus/test";

import { fakesModel } from "#/dev/fake-model.ts";

describe("the fake model of a browser check", () => {
  it("runs only when asked for and with no Better Auth secret, so never on a deployed Worker", () => {
    expect(fakesModel({ ASSISTANT_FAKE_MODEL: "true" })).toBe(true);
    expect(fakesModel({ ASSISTANT_FAKE_MODEL: "true", BETTER_AUTH_SECRET: "s" })).toBe(false);
    expect(fakesModel({})).toBe(false);
  });
});
