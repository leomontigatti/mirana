import { describe, expect, it } from "vite-plus/test";

import { lintProbes, text } from "./lint.test-support.ts";
import type { Diagnostic } from "./lint.test-support.ts";

// The router is invalidated only by `useRefresh`, which reads the live queries again too
// (`no-restricted-properties` in vite.config.ts, docs/adr/0016-live-updates-by-signal.md).

const probes = lintProbes("router");

const invalidations = (...files: string[]) =>
  probes.lint(...files).filter((d: Diagnostic) => d.code === "eslint(no-restricted-properties)");

const bareInvalidation = `import { useRouter } from "@tanstack/react-router";

export function useSave() {
  const router = useRouter();
  return () => router.invalidate();
}
`;

const otherRouterCalls = `import { useRouter } from "@tanstack/react-router";

export function useLeave() {
  const router = useRouter();
  return () => router.navigate({ to: "/" });
}
`;

describe("Router lint rule", { timeout: 30_000 }, () => {
  const bare = probes.probe("bare-invalidation.ts", bareInvalidation);
  const other = probes.probe("other-router-calls.ts", otherRouterCalls);
  const refresh = probes.existing("src/hooks/use-refresh.ts");

  it("rejects router.invalidate() and points to useRefresh", () => {
    const found = invalidations(bare);

    expect(found).toHaveLength(1);
    expect(found.map(text).join()).toContain("useRefresh");
  });

  it("accepts the router's other calls", () => {
    expect(invalidations(other)).toEqual([]);
  });

  it("accepts the invalidation inside useRefresh", () => {
    expect(invalidations(refresh)).toEqual([]);
  });
});
