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

function evidenceVerdictPayload(brutalTruth = "Specific pain and a narrow wedge.") {
  return {
    brutal_truth: brutalTruth,
    evidence_profile: {
      customer_problem: 2,
      value_behavior: 1,
      feasibility: 1,
      viability: 0,
      advantage: 1,
    },
    evidence_reasons: {
      customer_problem: "[F1] A specific customer problem is stated.",
      value_behavior: "[NONE] No observed behavior was supplied.",
      feasibility: "[F1] The founder describes a bounded workflow.",
      viability: "[NONE] No payer evidence was supplied.",
      advantage: "[F1] The founder names an alternative.",
    },
    recommended_next_test: "Run one bounded customer test.",
    next_experiment: {
      hypothesis: "The target user will choose the proposed workflow.",
      method: "Run five observed task tests.",
      metric: "Independent successful completions.",
      pass_threshold: "At least 3 of 5 complete and return.",
      fail_threshold: "Fewer than 2 of 5 complete.",
      timebox: "7 days",
    },
  };
}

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
          text: JSON.stringify(evidenceVerdictPayload()),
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
          text: JSON.stringify(
            evidenceVerdictPayload("The timeout must not outlive the caller."),
          ),
        },
      ],
    });
    const { liveVerdict } = await import("@/lib/ai");

    await liveVerdict("Bounded timeout", "founders");

    expect(clientOptions[0]).toMatchObject({ timeout: 32000, maxRetries: 0 });
  });
});
