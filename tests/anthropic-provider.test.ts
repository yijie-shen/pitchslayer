import { afterEach, describe, expect, it, vi } from "vitest";

const { clientOptions, createMessage } = vi.hoisted(() => ({
  clientOptions: [] as Array<Record<string, unknown>>,
  createMessage: vi.fn(),
}));

vi.mock("@anthropic-ai/sdk", () => ({
  default: class AnthropicMock {
    messages = { create: createMessage };

    constructor(options: Record<string, unknown>) {
      clientOptions.push(options);
    }
  },
}));

afterEach(() => {
  clientOptions.length = 0;
  createMessage.mockReset();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Anthropic request contract", () => {
  it("disables SDK retries and combines an explicit timeout with caller cancellation", async () => {
    vi.stubEnv("AI_PROVIDER", "anthropic");
    vi.stubEnv("ANTHROPIC_API_KEY", "unit-test-key");
    vi.stubEnv("AI_TIMEOUT_MS", "1234");
    createMessage.mockResolvedValue({
      content: [
        {
          type: "text",
          text: JSON.stringify({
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
      ],
    });
    const controller = new AbortController();
    const { liveVerdict } = await import("@/lib/ai");

    await liveVerdict("Visa-aware trip planner", "F-1 students", undefined, controller.signal);

    expect(clientOptions[0]).toMatchObject({
      apiKey: "unit-test-key",
      maxRetries: 0,
      timeout: 1234,
    });
    const requestOptions = createMessage.mock.calls[0][1] as { signal: AbortSignal };
    expect(requestOptions.signal.aborted).toBe(false);
    controller.abort();
    expect(requestOptions.signal.aborted).toBe(true);
  });

  it("caps an excessive configured timeout below the shortest client budget", async () => {
    vi.stubEnv("AI_PROVIDER", "anthropic");
    vi.stubEnv("ANTHROPIC_API_KEY", "unit-test-key");
    vi.stubEnv("AI_TIMEOUT_MS", "60000");
    createMessage.mockResolvedValue({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            verdict: "PIVOT",
            brutal_truth: "The timeout must not outlive the caller.",
            scorecard: {
              pain: 5,
              differentiation: 5,
              feasibility: 5,
              substitution_resistance: 5,
              demo_potential: 5,
            },
            score_reasons: {
              pain: "The pain is plausible but assumed.",
              differentiation: "The comparison is incomplete.",
              feasibility: "The bounded request is testable.",
              substitution_resistance: "The switching mechanism is unproven.",
              demo_potential: "The workflow can be demonstrated.",
            },
            recommended_pivot: "Keep one bounded request budget.",
          }),
        },
      ],
    });
    const { liveVerdict } = await import("@/lib/ai");

    await liveVerdict("Bounded timeout", "founders");

    expect(clientOptions[0]).toMatchObject({ timeout: 24000, maxRetries: 0 });
  });
});
