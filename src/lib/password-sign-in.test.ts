import { describe, expect, it } from "vite-plus/test";

import { signInWithPassword } from "#/lib/password-sign-in.ts";
import type { Fetcher } from "#/lib/password-sign-in.ts";

function answering(status: number, body: Record<string, string> = {}) {
  const requests: Request[] = [];
  const fetcher: Fetcher = async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    requests.push(new Request(new URL(url, "https://underthing.test"), init));
    return Response.json(body, { status });
  };
  return { fetcher, requests };
}

const credentials = { email: " ana@example.com ", password: "the-password" };

describe("signing in with a password", () => {
  it("posts the trimmed email and the password to Better Auth's sign-in route", async () => {
    const { fetcher, requests } = answering(200);

    expect(await signInWithPassword(credentials, fetcher)).toEqual({ ok: true });
    expect(requests.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
      ["POST", "/api/auth/sign-in/email"],
    ]);
    expect(await requests[0]?.json()).toEqual({
      email: "ana@example.com",
      password: "the-password",
    });
  });

  it.each([
    ["an empty email", { email: "  ", password: "the-password" }],
    ["an empty password", { email: "ana@example.com", password: "" }],
  ])("refuses %s as missing, and posts nothing", async (_, typed) => {
    const { fetcher, requests } = answering(200);

    expect(await signInWithPassword(typed, fetcher)).toEqual({
      ok: false,
      reason: "missingCredentials",
    });
    expect(requests).toEqual([]);
  });

  it("refuses an address over the rate limit as throttled", async () => {
    const { fetcher } = answering(429, { message: "Too many requests. Please try again later." });

    expect(await signInWithPassword(credentials, fetcher)).toEqual({
      ok: false,
      reason: "throttled",
    });
  });

  it("tells a deactivated member so", async () => {
    const { fetcher } = answering(403, { code: "BANNED_USER" });

    expect(await signInWithPassword(credentials, fetcher)).toEqual({
      ok: false,
      reason: "deactivated",
    });
  });

  it.each([401, 400])("refuses an answer of %i as a wrong email or password", async (status) => {
    const { fetcher } = answering(status, { code: "INVALID_EMAIL_OR_PASSWORD" });

    expect(await signInWithPassword(credentials, fetcher)).toEqual({
      ok: false,
      reason: "wrongCredentials",
    });
  });

  it.each([
    [403, "INVALID_ORIGIN"],
    [500, "INTERNAL_SERVER_ERROR"],
  ])("throws on an answer of %i with %s", async (status, code) => {
    const { fetcher } = answering(status, { code });

    await expect(signInWithPassword(credentials, fetcher)).rejects.toThrow();
  });
});
