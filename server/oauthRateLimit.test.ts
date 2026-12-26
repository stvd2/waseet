import { describe, expect, it, vi } from "vitest";
import { oauthRateLimit } from "./_core/oauth";

function run(ip: string) {
  const res = {
    statusCode: 200,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json: vi.fn(),
  };
  const next = vi.fn();
  oauthRateLimit({ ip, socket: {} } as never, res as never, next);
  return { res, next };
}

describe("oauthRateLimit", () => {
  it("allows normal sign-in traffic and caps abuse per IP", () => {
    for (let i = 0; i < 60; i++) expect(run("203.0.113.7").next).toHaveBeenCalled();
    const blocked = run("203.0.113.7");
    expect(blocked.next).not.toHaveBeenCalled();
    expect(blocked.res.statusCode).toBe(429);
    expect(run("203.0.113.8").next).toHaveBeenCalled();
  });
});
