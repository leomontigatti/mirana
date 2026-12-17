import { describe, expect, it } from "vite-plus/test";

import { modelUsageOf } from "#/organization/assistant-model.ts";

// What a call's usage, as TanStack AI's Anthropic adapter reports it, records:
// its `promptTokens` already holds the tokens read from and written to the cache.

describe("modelUsageOf", () => {
  it("keeps the whole input and records the cache's reads and writes apart", () => {
    expect(
      modelUsageOf({
        promptTokens: 3_000,
        completionTokens: 80,
        totalTokens: 3_080,
        promptTokensDetails: { cachedTokens: 2_500, cacheWriteTokens: 400 },
      }),
    ).toEqual({
      model: "claude-haiku-5-5",
      inputTokens: 3_000,
      cacheReadTokens: 2_500,
      cacheWriteTokens: 400,
      outputTokens: 80,
    });
  });

  it("records no cached input when the provider reports none", () => {
    expect(
      modelUsageOf({ promptTokens: 3_000, completionTokens: 80, totalTokens: 3_080 }),
    ).toMatchObject({ inputTokens: 3_000, cacheReadTokens: 0, cacheWriteTokens: 0 });
  });
});
