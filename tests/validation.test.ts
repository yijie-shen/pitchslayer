import { describe, expect, it } from "vitest";
import { finalScoreAfterGrade, type QA, type VerdictResult } from "@/lib/types";
import {
  INPUT_LIMITS,
  isSafeHttpUrl,
  parseCombatRequest,
  parseCombatResponse,
  parseLiveGradePayload,
  parseLiveVerdictPayload,
  parseSessionContextV1,
  parseVerdictRequest,
  parseVerdictResult,
  readJsonBody,
  type ValidationResult,
} from "@/lib/validation";

const provenance = {
  generationMode: "mock",
  evidenceMode: "cached-demo",
  degraded: false,
} as const;

const validVerdict = {
  provenance,
  verdict: "BUILD",
  brutalTruth: "The problem is specific and painful.",
  recommendedPivot: "Start with one campus and prove repeat use.",
  scorecard: {
    pain: 8,
    differentiation: 7,
    feasibility: 8,
    substitutionResistance: 6,
    demoPotential: 9,
  },
  evidence: [
    {
      title: "Comparable workflow",
      claim: "Students currently stitch together several tools.",
      url: "https://example.com/research",
      sourceType: "competitor",
    },
  ],
} satisfies VerdictResult;

const validQA = {
  agent: "Marcus VC",
  question: "Why do the first hundred users switch?",
  answer: "Twelve interviews showed that visa-aware constraints block booking.",
  score: 8,
  critique: "Specific evidence and a clear switching trigger.",
} satisfies QA;

const normalizedClaimBrief = {
  currentAlternative: "",
  ventureStage: "explore",
  evidenceKind: "claim",
  evidenceCount: 0,
  evidenceDirection: "untested",
  evidenceSummary: "",
} as const;

const validLiveVerdictPayload = {
  brutal_truth: "  Narrow the wedge.  ",
  evidence_profile: {
    customer_problem: 2,
    value_behavior: 1,
    feasibility: 1,
    viability: 0,
    advantage: 1,
  },
  evidence_reasons: {
    customer_problem: "[F1] The named user has an urgent constraint.",
    value_behavior: "[NONE] No observed customer behavior was supplied.",
    feasibility: "[W1] The first workflow is bounded.",
    viability: "[NONE] No payer evidence was supplied.",
    advantage: "[W2] A named alternative misses the constraint.",
  },
  recommended_next_test: "  Start with visa-risk alerts.  ",
  next_experiment: {
    hypothesis: "  F-1 students will choose a visa-risk check.  ",
    method: "  Run five observed task tests.  ",
    metric: "  Independent successful completions.  ",
    pass_threshold: "  At least 3 of 5 complete and return.  ",
    fail_threshold: "  Fewer than 2 of 5 complete.  ",
    timebox: "  7 days  ",
  },
} as const;

function expectFailure<T>(
  result: ValidationResult<T>,
  code: string,
  status: number,
): Exclude<ValidationResult<T>, { ok: true }> {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected validation to fail.");
  expect(result.error.code).toBe(code);
  expect(result.status).toBe(status);
  return result;
}

describe("request body validation", () => {
  it("rejects malformed JSON with the stable API error envelope", async () => {
    const result = await readJsonBody(
      new Request("http://localhost/api/verdict", { method: "POST", body: "{" }),
    );

    expectFailure(result, "INVALID_JSON", 400);
  });

  it("rejects a declared body larger than 64 KB before parsing it", async () => {
    const result = await readJsonBody(
      new Request("http://localhost/api/verdict", {
        method: "POST",
        headers: { "content-length": String(INPUT_LIMITS.requestBytes + 1) },
        body: "{}",
      }),
    );

    expectFailure(result, "PAYLOAD_TOO_LARGE", 413);
  });

  it("measures the real UTF-8 byte size when content-length is absent", async () => {
    const result = await readJsonBody(
      new Request("http://localhost/api/verdict", {
        method: "POST",
        body: JSON.stringify({ idea: "界".repeat(22_000) }),
      }),
    );

    expectFailure(result, "PAYLOAD_TOO_LARGE", 413);
  });
});

describe("verdict request validation", () => {
  it("trims text without changing its casing", () => {
    const result = parseVerdictRequest({
      idea: "  Visa-Aware Planner  ",
      targetUser: "  F-1 Students  ",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        idea: "Visa-Aware Planner",
        targetUser: "F-1 Students",
        ...normalizedClaimBrief,
      },
    });
  });

  it("allows an omitted optional target user but rejects null and non-string values", () => {
    expect(parseVerdictRequest({ idea: "A focused idea" })).toEqual({
      ok: true,
      value: { idea: "A focused idea", targetUser: "", ...normalizedClaimBrief },
    });

    expectFailure(
      parseVerdictRequest({ idea: "A focused idea", targetUser: null }),
      "INVALID_REQUEST",
      400,
    );
    expectFailure(
      parseVerdictRequest({ idea: "A focused idea", targetUser: 42 }),
      "INVALID_REQUEST",
      400,
    );
  });

  it("rejects blank and oversized ideas", () => {
    const blank = expectFailure(
      parseVerdictRequest({ idea: "   ", targetUser: "students" }),
      "INVALID_REQUEST",
      400,
    );
    expect(blank.error.field).toBe("idea");

    const oversized = expectFailure(
      parseVerdictRequest({
        idea: "a".repeat(INPUT_LIMITS.idea + 1),
        targetUser: "students",
      }),
      "PAYLOAD_TOO_LARGE",
      413,
    );
    expect(oversized.error.field).toBe("idea");
  });

  it("normalizes declared evidence and enforces its minimum provenance", () => {
    expect(
      parseVerdictRequest({
        idea: "  Visa-aware planner  ",
        targetUser: "  F-1 students  ",
        currentAlternative: "  Advisor spreadsheets  ",
        ventureStage: "validate",
        evidenceKind: "interview",
        evidenceCount: 12,
        evidenceDirection: "mixed",
        evidenceSummary: "  Seven repeated the same booking failure.  ",
      }),
    ).toEqual({
      ok: true,
      value: {
        idea: "Visa-aware planner",
        targetUser: "F-1 students",
        currentAlternative: "Advisor spreadsheets",
        ventureStage: "validate",
        evidenceKind: "interview",
        evidenceCount: 12,
        evidenceDirection: "mixed",
        evidenceSummary: "Seven repeated the same booking failure.",
      },
    });

    expectFailure(
      parseVerdictRequest({
        idea: "Visa-aware planner",
        evidenceKind: "claim",
        evidenceDirection: "supports",
      }),
      "INVALID_REQUEST",
      400,
    );
    expectFailure(
      parseVerdictRequest({
        idea: "Visa-aware planner",
        evidenceKind: "interview",
        evidenceCount: 0,
        evidenceDirection: "supports",
        evidenceSummary: "One person agreed.",
      }),
      "INVALID_REQUEST",
      400,
    );
  });
});

describe("combat request validation", () => {
  it("accepts a clean opening request", () => {
    expect(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
      }),
    ).toEqual({
      ok: true,
      value: {
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        ...normalizedClaimBrief,
        history: [],
      },
    });
  });

  it("accepts optional run and score context without requiring it from legacy clients", () => {
    const runId = "9d80ec19-2c78-4d78-904f-7f260cfca1df";
    expect(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
        runId,
        currentScore: 82,
      }),
    ).toEqual({
      ok: true,
      value: {
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        ...normalizedClaimBrief,
        history: [],
        runId,
        currentScore: 82,
      },
    });

    expect(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
      }),
    ).toMatchObject({ ok: true });
  });

  it("accepts a bounded signed session token and rejects malformed token text", () => {
    const token = `${"a".repeat(32)}.${"b".repeat(43)}`;
    expect(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
        sessionToken: token,
      }),
    ).toMatchObject({ ok: true, value: { sessionToken: token } });

    expectFailure(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
        sessionToken: "not a signed token",
      }),
      "INVALID_SESSION",
      400,
    );
  });

  it("rejects malformed run ids and out-of-range current scores", () => {
    expectFailure(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
        runId: "contains spaces",
      }),
      "INVALID_REQUEST",
      400,
    );
    expectFailure(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
        currentScore: 100.5,
      }),
      "INVALID_REQUEST",
      400,
    );
  });

  it("requires pendingQuestion and answer together", () => {
    expectFailure(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
        answer: "Evidence-backed answer",
      }),
      "INVALID_REQUEST",
      400,
    );

    expectFailure(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [],
        pendingQuestion: {
          agent: "Marcus VC",
          question: "Why do users switch?",
        },
      }),
      "INVALID_REQUEST",
      400,
    );
  });

  it("rejects malformed history entries and histories beyond six rounds", () => {
    expectFailure(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: [{ ...validQA, score: 7.5 }],
      }),
      "INVALID_REQUEST",
      400,
    );

    expectFailure(
      parseCombatRequest({
        idea: "Visa-aware travel planner",
        targetUser: "F-1 students",
        history: Array.from({ length: 7 }, () => validQA),
      }),
      "PAYLOAD_TOO_LARGE",
      413,
    );
  });

  it("returns 409 when a completed session is graded again", () => {
    const result = parseCombatRequest({
      idea: "Visa-aware travel planner",
      targetUser: "F-1 students",
      history: Array.from({ length: 6 }, () => validQA),
      pendingQuestion: {
        agent: "Dev PM",
        question: "What is the final implementation tradeoff?",
      },
      answer: "A bounded implementation answer.",
    });

    expectFailure(result, "SESSION_COMPLETE", 409);
  });
});

describe("combat score telemetry", () => {
  it("uses the client score when present and derives a legacy score when absent", () => {
    expect(finalScoreAfterGrade(82, [], 6)).toBe(88);
    expect(finalScoreAfterGrade(98, [], 6)).toBe(100);
    expect(
      finalScoreAfterGrade(
        undefined,
        [
          { ...validQA, score: 6 },
          { ...validQA, score: 8 },
        ],
        -6,
      ),
    ).toBe(94);
  });
});

describe("response validation", () => {
  it("accepts a complete verdict and preserves its provenance", () => {
    expect(parseVerdictResult(validVerdict)).toEqual({ ok: true, value: validVerdict });
  });

  it("preserves an anonymous run id while accepting legacy verdicts without one", () => {
    const runId = "9d80ec19-2c78-4d78-904f-7f260cfca1df";

    expect(parseVerdictResult({ ...validVerdict, runId })).toEqual({
      ok: true,
      value: { ...validVerdict, runId },
    });
    expect(parseVerdictResult(validVerdict)).toEqual({ ok: true, value: validVerdict });
  });

  it("rejects unsafe evidence URLs and invalid scorecard values", () => {
    expect(isSafeHttpUrl("https://example.com/path")).toBe(true);
    expect(isSafeHttpUrl("http://localhost:3131/demo")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("/relative/path")).toBe(false);

    expectFailure(
      parseVerdictResult({
        ...validVerdict,
        evidence: [{ ...validVerdict.evidence[0], url: "javascript:alert(1)" }],
      }),
      "INVALID_RESPONSE",
      502,
    );

    expectFailure(
      parseVerdictResult({
        ...validVerdict,
        scorecard: { ...validVerdict.scorecard, pain: 10.5 },
      }),
      "INVALID_RESPONSE",
      502,
    );
  });

  it("validates combat response shape, provenance, and integer deltas", () => {
    expect(
      parseCombatResponse({
        provenance,
        done: false,
        graded: { score: 8, critique: "Specific and credible.", delta: 3 },
        next: { agent: "Priya Customer", question: "Would a student pay for it?" },
      }),
    ).toMatchObject({ ok: true });

    expectFailure(
      parseCombatResponse({
        provenance,
        done: false,
        graded: { score: 8, critique: "Specific and credible.", delta: 1.5 },
      }),
      "INVALID_RESPONSE",
      502,
    );

    expectFailure(
      parseCombatResponse({
        provenance: { ...provenance, degraded: "no" },
        done: true,
      }),
      "INVALID_RESPONSE",
      502,
    );
  });

  it("normalizes Anthropic snake_case verdict and grade payloads", () => {
    const verdict = parseLiveVerdictPayload(validLiveVerdictPayload);
    expect(verdict).toEqual({
      ok: true,
      value: {
        brutalTruth: "Narrow the wedge.",
        rawProfile: {
          customerProblem: 2,
          valueBehavior: 1,
          feasibility: 1,
          viability: 0,
          advantage: 1,
        },
        rationales: {
          customerProblem: "[F1] The named user has an urgent constraint.",
          valueBehavior: "[NONE] No observed customer behavior was supplied.",
          feasibility: "[W1] The first workflow is bounded.",
          viability: "[NONE] No payer evidence was supplied.",
          advantage: "[W2] A named alternative misses the constraint.",
        },
        recommendedPivot: "Start with visa-risk alerts.",
        nextExperiment: {
          hypothesis: "F-1 students will choose a visa-risk check.",
          method: "Run five observed task tests.",
          metric: "Independent successful completions.",
          passThreshold: "At least 3 of 5 complete and return.",
          failThreshold: "Fewer than 2 of 5 complete.",
          timebox: "7 days",
        },
      },
    });

    const grade = parseLiveGradePayload({
      score: 9,
      critique: "  Strong evidence.  ",
      next_agent: "Priya Customer",
      next_question: "  What would make you pay?  ",
    });
    expect(grade).toEqual({
      ok: true,
      value: {
        score: 9,
        critique: "Strong evidence.",
        nextAgent: "Priya Customer",
        nextQuestion: "What would make you pay?",
      },
    });
  });

  it("rejects malformed live model payloads", () => {
    expectFailure(
      parseLiveVerdictPayload({
        ...validLiveVerdictPayload,
        evidence_profile: {
          ...validLiveVerdictPayload.evidence_profile,
          customer_problem: 5,
        },
      }),
      "INVALID_RESPONSE",
      502,
    );

    expectFailure(
      parseLiveVerdictPayload(validLiveVerdictPayload, {
        availableWebEvidenceCount: 1,
      }),
      "INVALID_RESPONSE",
      502,
    );

    expectFailure(
      parseLiveVerdictPayload({
        ...validLiveVerdictPayload,
        evidence_reasons: {
          ...validLiveVerdictPayload.evidence_reasons,
          customer_problem: "[NONE, F1] Conflicting source declaration.",
        },
      }),
      "INVALID_RESPONSE",
      502,
    );

    expectFailure(
      parseLiveGradePayload({
        score: 8,
        critique: "Good evidence.",
        next_agent: "Unknown Panelist",
        next_question: "What next?",
      }),
      "INVALID_RESPONSE",
      502,
    );
  });

  it("validates versioned session storage snapshots", () => {
    expect(
      parseSessionContextV1({
        version: 1,
        brief: { idea: "Visa-aware travel planner", targetUser: "F-1 students" },
        verdict: validVerdict,
        provenance,
      }),
    ).toMatchObject({ ok: true });

    expectFailure(
      parseSessionContextV1({
        version: 2,
        brief: { idea: "Visa-aware travel planner", targetUser: "F-1 students" },
        verdict: validVerdict,
        provenance,
      }),
      "INVALID_REQUEST",
      400,
    );
  });
});
