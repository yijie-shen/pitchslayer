import { afterEach, describe, expect, it, vi } from "vitest";
import { defenseEntryScore, SCORE_MODEL, type QA } from "@/lib/types";

const runId = "9d80ec19-2c78-4d78-904f-7f260cfca1df";
const historyItem: QA = {
  agent: "Marcus VC",
  question: "Why do users switch?",
  answer: "Interview evidence supports the switch.",
  score: 8,
  critique: "Specific enough to continue.",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

function telemetryRecord(consoleSpy: ReturnType<typeof vi.spyOn>): Record<string, unknown> {
  const call = consoleSpy.mock.calls.find((items: unknown[]) =>
    String(items[0]).startsWith("[telemetry] "),
  );
  if (!call) throw new Error("Expected a telemetry record.");
  return JSON.parse(String(call[0]).replace(/^\[telemetry\] /, ""));
}

describe("API telemetry", () => {
  it("returns and records a fresh anonymous verdict run id", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { POST } = await import("@/app/api/verdict/route");

    const response = await POST(
      new Request("http://localhost/api/verdict", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.82",
        },
        body: JSON.stringify({
          idea: "A private verdict brief that must not enter telemetry",
          targetUser: "founders",
          sid: "anonymous-session",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    const record = telemetryRecord(consoleSpy);
    expect(body.runId).toMatch(/^[\w-]{8,64}$/);
    expect(record).toMatchObject({
      event: "verdict_served",
      runId: body.runId,
      evidenceMode: "cached-demo",
    });
    expect(record.durationMs).toEqual(expect.any(Number));
    expect(record).not.toHaveProperty("idea");
    expect(JSON.stringify(record)).not.toContain("private verdict brief");
  });

  it("keeps live-search evidence and provenance when the model falls back", async () => {
    vi.stubEnv("AI_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test-key");
    vi.stubEnv("TAVILY_API_KEY", "unit-test-search-key");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("api.tavily.com")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  title: "Competitor pricing evidence",
                  url: "https://one.example/pricing",
                  content: "A detailed competitor pricing claim long enough to pass evidence filtering.",
                },
                {
                  title: "Customer alternative evidence",
                  url: "https://two.example/report",
                  content: "A detailed customer alternative claim from a separate source for comparison.",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        throw new Error("MODEL_UNAVAILABLE");
      }),
    );
    const { POST } = await import("@/app/api/verdict/route");

    const response = await POST(
      new Request("http://localhost/api/verdict", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.84" },
        body: JSON.stringify({
          idea: "A founder workflow with live market search",
          targetUser: "founders",
          sid: "anonymous-session",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.provenance).toMatchObject({
      generationMode: "mock",
      evidenceMode: "live-search",
      degraded: true,
    });
    expect(body.evidence[0].title).toBe("Competitor pricing evidence");
    expect(body.assessment).toMatchObject({
      webEvidenceLevel: 1,
      profile: {
        customerProblem: 0,
        valueBehavior: 0,
        feasibility: 0,
        viability: 0,
        advantage: 0,
      },
    });
    expect(telemetryRecord(consoleSpy)).toMatchObject({
      event: "verdict_served",
      evidenceMode: "live-search",
      degraded: true,
    });
  });

  it("records the A/B style and run context when combat opens", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { POST } = await import("@/app/api/combat/route");

    const response = await POST(
      new Request("http://localhost/api/combat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.81",
        },
        body: JSON.stringify({
          idea: "A private brief that must not enter telemetry",
          targetUser: "founders",
          history: [],
          runId,
          currentScore: 100,
          sid: "anonymous-session",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const record = telemetryRecord(consoleSpy);
    expect(record).toMatchObject({
      event: "combat_opened",
      runId,
      evidenceMode: "cached-demo",
      provider: "mock",
    });
    expect(["hardline", "socratic"]).toContain(record.style);
    expect(record.durationMs).toEqual(expect.any(Number));
  });

  it("marks a mock opening as degraded when live mode cannot serve it", async () => {
    vi.stubEnv("AI_PROVIDER", "deepseek");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const [{ POST: verdictPost }, { POST: combatPost }] = await Promise.all([
      import("@/app/api/verdict/route"),
      import("@/app/api/combat/route"),
    ]);

    const verdictResponse = await verdictPost(
      new Request("http://localhost/api/verdict", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.78",
        },
        body: JSON.stringify({
          idea: "A live-mode brief with no usable opening evidence",
          targetUser: "founders",
          sid: "anonymous-session",
        }),
      }),
    );
    const verdict = await verdictResponse.json();
    consoleSpy.mockClear();

    const response = await combatPost(
      new Request("http://localhost/api/combat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.79",
        },
        body: JSON.stringify({
          idea: "A live-mode brief with no usable opening evidence",
          targetUser: "founders",
          history: [],
          runId: verdict.runId,
          sessionToken: verdict.sessionToken,
          currentScore: defenseEntryScore(verdict),
          sid: "anonymous-session",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.provenance).toMatchObject({
      generationMode: "mock",
      evidenceMode: "cached-demo",
      degraded: true,
    });
    expect(telemetryRecord(consoleSpy)).toMatchObject({
      event: "combat_opened",
      provider: "mock",
      evidenceMode: "cached-demo",
      degraded: true,
    });

    consoleSpy.mockClear();
    const entryScore = defenseEntryScore(verdict);
    const gradeResponse = await combatPost(
      new Request("http://localhost/api/combat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.77",
        },
        body: JSON.stringify({
          idea: "A live-mode brief with no usable opening evidence",
          targetUser: "founders",
          history: [],
          pendingQuestion: body.next,
          answer: "Twelve interviews identified a measurable switching signal.",
          runId: verdict.runId,
          sessionToken: body.sessionToken,
          currentScore: entryScore,
          sid: "anonymous-session",
        }),
      }),
    );
    expect(gradeResponse.status).toBe(200);
    const fallbackGrade = await gradeResponse.json();
    expect(fallbackGrade.graded).toMatchObject({ delta: 0 });
    expect(fallbackGrade.graded.critique).toContain("not counted");
    expect(telemetryRecord(consoleSpy)).toMatchObject({
      event: "answer_graded",
      scoreBefore: entryScore,
      scoreAfter: entryScore,
      scoreModel: SCORE_MODEL,
      degraded: true,
    });
  });

  it("emits the final panel score for the last combat round", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { POST } = await import("@/app/api/combat/route");

    const response = await POST(
      new Request("http://localhost/api/combat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.80",
        },
        body: JSON.stringify({
          idea: "A private brief that must not enter telemetry",
          targetUser: "founders",
          history: Array.from({ length: 5 }, () => historyItem),
          pendingQuestion: {
            agent: "Dev PM",
            question: "What is the final implementation tradeoff?",
          },
          answer: "A private answer that must not enter telemetry",
          currentScore: 84,
          runId,
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    const record = telemetryRecord(consoleSpy);
    expect(record).toMatchObject({
      event: "combat_completed",
      runId,
      round: 6,
      finalScore: Math.max(0, Math.min(100, 84 + body.graded.delta)),
      scoreBefore: 84,
      scoreAfter: Math.max(0, Math.min(100, 84 + body.graded.delta)),
      scoreModel: SCORE_MODEL,
      evidenceMode: "cached-demo",
    });
    expect(record.durationMs).toEqual(expect.any(Number));
    expect(record).not.toHaveProperty("idea");
    expect(record).not.toHaveProperty("answer");
    expect(JSON.stringify(record)).not.toContain("private brief");
    expect(JSON.stringify(record)).not.toContain("private answer");
  });

  it("keeps feedback on the same anonymous run with evidence and timing metadata", async () => {
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { POST } = await import("@/app/api/feedback/route");

    const response = await POST(
      new Request("http://localhost/api/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.83",
        },
        body: JSON.stringify({
          helpful: true,
          round: 2,
          score: 8,
          runId,
          evidenceMode: "live-search",
          sid: "anonymous-session",
        }),
      }),
    );

    expect(response.status).toBe(204);
    const record = telemetryRecord(consoleSpy);
    expect(record).toMatchObject({
      event: "critique_feedback",
      runId,
      evidenceMode: "live-search",
      helpful: true,
      round: 2,
      score: 8,
    });
    expect(record.durationMs).toEqual(expect.any(Number));
  });
});
