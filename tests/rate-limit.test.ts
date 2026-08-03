import { describe, expect, it } from "vitest";
import { checkActorRateLimit, checkRateLimit, clientKey } from "@/lib/rate-limit";

describe("best-effort API rate limiter", () => {
  it("bounds in-memory client buckets by evicting the oldest active key", () => {
    const route = `bounded-${crypto.randomUUID()}`;
    for (let index = 0; index < 5_001; index += 1) {
      expect(checkRateLimit(`client-${index}`, route, 1, 60_000).allowed).toBe(true);
    }

    expect(checkRateLimit("client-0", route, 1, 60_000).allowed).toBe(true);
  });

  it("does not use arbitrary forwarded header text as a bucket key", () => {
    const request = new Request("https://pitchslayer.test/api/verdict", {
      headers: { "x-forwarded-for": "attacker-controlled-unbounded-key" },
    });

    expect(clientKey(request)).toBe("unknown");
  });
});

describe("actor-aware rate limiting behind shared NAT", () => {
  it("gives each anonymous browser its own budget on a shared classroom IP", () => {
    const route = `nat-${crypto.randomUUID()}`;
    // 12 distinct sids behind one IP each make one request: the old pure-IP
    // window (10/min) would have rejected the 11th human.
    for (let index = 0; index < 12; index += 1) {
      expect(
        checkActorRateLimit("203.0.113.7", `sid-${index}`, route, 10, 60_000).allowed,
      ).toBe(true);
    }
  });

  it("still enforces the per-actor budget for a single browser", () => {
    const route = `actor-${crypto.randomUUID()}`;
    for (let index = 0; index < 10; index += 1) {
      expect(checkActorRateLimit("203.0.113.8", "sid-a", route, 10, 60_000).allowed).toBe(true);
    }
    expect(checkActorRateLimit("203.0.113.8", "sid-a", route, 10, 60_000).allowed).toBe(false);
    // A different browser on the same IP is unaffected by that actor's limit.
    expect(checkActorRateLimit("203.0.113.8", "sid-b", route, 10, 60_000).allowed).toBe(true);
  });

  it("caps sid rotation with the coarse per-IP ceiling", () => {
    const route = `ceiling-${crypto.randomUUID()}`;
    let rejected = 0;
    for (let index = 0; index < 70; index += 1) {
      const result = checkActorRateLimit("203.0.113.9", `rotating-${index}`, route, 10, 60_000);
      if (!result.allowed) rejected += 1;
    }
    expect(rejected).toBeGreaterThan(0);
  });

  it("falls back to strict per-IP limiting when no sid is supplied", () => {
    const route = `nosid-${crypto.randomUUID()}`;
    for (let index = 0; index < 10; index += 1) {
      expect(checkActorRateLimit("203.0.113.10", undefined, route, 10, 60_000).allowed).toBe(true);
    }
    expect(checkActorRateLimit("203.0.113.10", undefined, route, 10, 60_000).allowed).toBe(false);
  });
});
