import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("API request boundary", () => {
  it("fails before search or model spend when a production build is missing its signing secret", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_SIGNING_SECRET", "");
    vi.stubEnv("AI_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "configured-live-key");
    vi.stubEnv("TAVILY_API_KEY", "configured-search-key");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { POST } = await import("@/app/api/verdict/route");

    const response = await POST(
      new Request("https://pitchslayer.test/api/verdict", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idea: "A paid live request", targetUser: "founders" }),
      }),
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      code: "SERVER_MISCONFIGURED",
      retryable: true,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects non-JSON verdict requests before processing and disables caching", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const { POST } = await import("@/app/api/verdict/route");

    const response = await POST(
      new Request("https://pitchslayer.test/api/verdict", {
        method: "POST",
        headers: {
          "content-type": "text/plain",
          "x-forwarded-for": "203.0.113.201",
        },
        body: JSON.stringify({ idea: "Cross-site form post", targetUser: "founders" }),
      }),
    );

    expect(response.status).toBe(415);
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.json()).resolves.toMatchObject({
      code: "UNSUPPORTED_MEDIA_TYPE",
      retryable: false,
    });
  });

  it("rejects cross-site browser requests even when their payload is valid JSON", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const { POST } = await import("@/app/api/verdict/route");

    const response = await POST(
      new Request("https://pitchslayer.test/api/verdict", {
        method: "POST",
        headers: {
          "content-type": "application/json; charset=utf-8",
          origin: "https://attacker.example",
          "sec-fetch-site": "cross-site",
          "x-forwarded-for": "203.0.113.202",
        },
        body: JSON.stringify({ idea: "Cross-site JSON", targetUser: "founders" }),
      }),
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.json()).resolves.toMatchObject({
      code: "CROSS_SITE_REQUEST",
      retryable: false,
    });
  });

  it("applies the same JSON-only, no-store boundary to combat, feedback, and session verification", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const [{ POST: combatPost }, { POST: feedbackPost }, { POST: sessionPost }] = await Promise.all([
      import("@/app/api/combat/route"),
      import("@/app/api/feedback/route"),
      import("@/app/api/session/route"),
    ]);

    const makeRequest = (path: string, ip: string) =>
      new Request(`https://pitchslayer.test${path}`, {
        method: "POST",
        headers: { "content-type": "text/plain", "x-forwarded-for": ip },
        body: "{}",
      });
    const [combat, feedback, session] = await Promise.all([
      combatPost(makeRequest("/api/combat", "203.0.113.203")),
      feedbackPost(makeRequest("/api/feedback", "203.0.113.204")),
      sessionPost(makeRequest("/api/session", "203.0.113.206")),
    ]);

    for (const response of [combat, feedback, session]) {
      expect(response.status).toBe(415);
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
  });

  it("propagates verdict request cancellation to the live model call", async () => {
    vi.stubEnv("AI_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    vi.stubEnv("TAVILY_API_KEY", "");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  verdict: "BUILD",
                  brutal_truth: "A narrow wedge with direct evidence.",
                  scorecard: {
                    pain: 8,
                    differentiation: 7,
                    feasibility: 8,
                    substitution_resistance: 6,
                    demo_potential: 9,
                  },
                  score_reasons: {
                    pain: "Specific user pain is stated.",
                    differentiation: "A named alternative is compared.",
                    feasibility: "The scope is testable.",
                    substitution_resistance: "The switching mechanism is described.",
                    demo_potential: "The workflow can be demonstrated.",
                  },
                  recommended_pivot: "Start with one university.",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    const { POST } = await import("@/app/api/verdict/route");

    const response = await POST(
      new Request("https://pitchslayer.test/api/verdict", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://pitchslayer.test",
          "sec-fetch-site": "same-origin",
          "x-forwarded-for": "203.0.113.205",
        },
        body: JSON.stringify({ idea: "A narrow live idea", targetUser: "founders" }),
        signal: controller.signal,
      }),
    );

    expect(response.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.signal as AbortSignal).aborted).toBe(false);
    controller.abort();
    expect((init.signal as AbortSignal).aborted).toBe(true);
  });
});
