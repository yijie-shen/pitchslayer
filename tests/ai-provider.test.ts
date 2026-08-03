import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveEnabled, liveProvider, liveVerdict } from "@/lib/ai";

const ENV_KEYS = [
  "AI_PROVIDER",
  "DEEPSEEK_API_KEY",
  "ANTHROPIC_API_KEY",
] as const;
const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]]),
) as Record<(typeof ENV_KEYS)[number], string | undefined>;

function restoreEnv(): void {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(() => {
  restoreEnv();
  vi.unstubAllGlobals();
});

describe("AI provider selection", () => {
  it("defaults to mock even when a key exists without an explicit provider", () => {
    process.env.DEEPSEEK_API_KEY = "unit-test-key";
    expect(liveProvider()).toBeUndefined();
    expect(liveEnabled()).toBe(false);
  });

  it("honors explicit mock mode even when live keys exist", () => {
    process.env.AI_PROVIDER = "mock";
    process.env.DEEPSEEK_API_KEY = "unit-test-key";
    process.env.ANTHROPIC_API_KEY = "unit-test-key";
    expect(liveProvider()).toBeUndefined();
    expect(liveEnabled()).toBe(false);
  });

  it("selects DeepSeek only when configured explicitly", () => {
    process.env.AI_PROVIDER = "deepseek";
    expect(liveProvider()).toBe("deepseek");
    expect(liveEnabled()).toBe(true);
  });
});

describe("DeepSeek request contract", () => {
  it("uses JSON Output, non-thinking flash mode, and derives the verdict from scores", async () => {
    process.env.AI_PROVIDER = "deepseek";
    process.env.DEEPSEEK_API_KEY = "unit-test-key";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  verdict: "BUILD",
                  brutal_truth: "Specific pain and a narrow wedge.",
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
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const requestController = new AbortController();
    const result = await liveVerdict(
      "Visa-aware trip planner",
      "F-1 students",
      undefined,
      requestController.signal,
    );

    expect(result.provenance).toMatchObject({
      generationMode: "live",
      degraded: false,
      provider: "deepseek",
    });
    // The provider said BUILD, but 8/7/8/6/9 weighs to 7.45. The server owns
    // the decision boundary and therefore returns PIVOT consistently.
    expect(result.verdict).toBe("PIVOT");
    expect(fetchMock).toHaveBeenCalledOnce();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer unit-test-key",
      "Content-Type": "application/json",
    });

    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      model: "deepseek-v4-flash",
      response_format: { type: "json_object" },
      thinking: { type: "disabled" },
      temperature: 0,
    });
    expect(body.stream).toBeUndefined();
    expect(body.messages[0].content).toContain("JSON");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect((init.signal as AbortSignal).aborted).toBe(false);
    requestController.abort();
    expect((init.signal as AbortSignal).aborted).toBe(true);
  });
});
