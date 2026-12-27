import { resolveConfig } from "vite-plus";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { productionBuild } from "./production-build.ts";

const resolve = (command: "build" | "serve", nodeEnv: string) => {
  vi.stubEnv("NODE_ENV", nodeEnv);
  return resolveConfig({ configFile: false, envDir: false, plugins: [productionBuild()] }, command);
};

describe("a build", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is refused when NODE_ENV makes it a development one", async () => {
    await expect(resolve("build", "development")).rejects.toThrow(/NODE_ENV/);
  });

  it("goes on as a production one, and so does the dev server", async () => {
    await expect(resolve("build", "production")).resolves.toMatchObject({ isProduction: true });
    await expect(resolve("serve", "development")).resolves.toMatchObject({ isProduction: false });
  });
});
