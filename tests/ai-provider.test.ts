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
  it("uses JSON Output, non-thinking mode, and derives TEST from the evidence gates", async () => {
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
                  brutal_truth: "Specific pain and a narrow wedge.",
                  evidence_profile: {
                    customer_problem: 4,
                    value_behavior: 4,
                    feasibility: 4,
                    viability: 4,
                    advantage: 4,
                  },
                  evidence_reasons: {
                    customer_problem: "[F1] Specific user pain is stated.",
                    value_behavior: "[NONE] No observed behavior was supplied.",
                    feasibility: "[F1] The founder describes a bounded scope.",
                    viability: "[NONE] No payer evidence was supplied.",
                    advantage: "[F1] The founder names an alternative.",
                  },
                  recommended_next_test: "Start with one university.",
                  next_experiment: {
                    hypothesis: "F-1 students will choose visa-aware checks.",
                    method: "Run five observed task tests.",
                    metric: "Independent successful completions.",
                    pass_threshold: "At least 3 of 5 complete and return.",
                    fail_threshold: "Fewer than 2 of 5 complete.",
                    timebox: "7 days",
                  },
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
      model: "deepseek-v4-flash",
    });
    // Model-proposed levels cannot outrun the evidence supplied by the founder.
    // A default claim-only brief is E0, so the server caps every domain at E0.
    expect(result.verdict).toBe("TEST");
    expect(result.assessment).toMatchObject({
      founderEvidenceLevel: 0,
      evidenceCap: 0,
      readiness: 0,
      profile: {
        customerProblem: 0,
        valueBehavior: 0,
        feasibility: 0,
        viability: 0,
        advantage: 0,
      },
    });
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
