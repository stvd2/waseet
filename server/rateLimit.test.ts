import type { Request } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "./rateLimit.js";

function request(headers: Record<string, string>, remoteAddress = "127.0.0.1") {
  return {
    headers,
    ip: "203.0.113.99",
    socket: { remoteAddress },
  } as unknown as Request;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("clientIp", () => {
  it("uses Vercel's platform-managed forwarded IP", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("TRUST_PROXY", "");

    expect(
      clientIp(
        request({
          "x-vercel-forwarded-for": "198.51.100.23, 10.0.0.1",
          "x-forwarded-for": "192.0.2.44",
        })
      )
    ).toBe("198.51.100.23");
  });

  it("falls back to the socket peer on Vercel if the platform header is absent", () => {
    vi.stubEnv("VERCEL", "1");

    expect(clientIp(request({ "x-forwarded-for": "192.0.2.44" }, "10.0.0.9"))).toBe("10.0.0.9");
  });

  it("uses x-forwarded-for only when TRUST_PROXY is explicitly enabled", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TRUST_PROXY", "1");

    expect(clientIp(request({ "x-forwarded-for": "198.51.100.24, 10.0.0.1" }))).toBe("198.51.100.24");
  });

  it("ignores forwarding headers and Express req.ip by default", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TRUST_PROXY", "");

    expect(clientIp(request({ "x-forwarded-for": "192.0.2.44" }, "127.0.0.1"))).toBe("127.0.0.1");
  });
});
