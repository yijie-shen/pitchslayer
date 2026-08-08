import { describe, expect, it } from "vitest";
import { mockGrade, mockNextQuestion, mockVerdict } from "@/lib/mock";
import {
  deltaAfterRound,
  deltaFromScore,
  scoreAfterRound,
  scorePathFromHistory,
  startingScoreFromScorecard,
  verdictFromScorecard,
  weightedScorecardScore,
} from "@/lib/types";

describe("deterministic demo verdicts", () => {
  it.each([
    ["AI pitch coach", "founders"],
    ["Visa travel assistant", "Students"],
    [
      "Visa-aware travel planner for international students",
      "F-1 students at US universities",
    ],
  ] as const)("holds unsupported brief %s at TEST", (idea, targetUser) => {
    const result = mockVerdict(idea, targetUser);

    expect(result.provenance).toEqual({
      generationMode: "mock",
      evidenceMode: "cached-demo",
      degraded: false,
    });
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
    expect(result.nextExperiment).toMatchObject({
      metric: expect.any(String),
      passThreshold: expect.any(String),
      failThreshold: expect.any(String),
      timebox: expect.any(String),
    });
    for (const score of Object.values(result.scorecard)) {
      expect(Number.isInteger(score)).toBe(true);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(10);
    }
    expect(result.evidence).toHaveLength(4);
  });

  it("returns the same payload for the same brief", () => {
    const args = ["Visa travel assistant", "Students"] as const;

    expect(mockVerdict(...args)).toEqual(mockVerdict(...args));
  });

  it("marks a live-provider fallback as degraded without changing demo provenance", () => {
    const result = mockVerdict("Visa travel assistant", "Students", { degraded: true });

    expect(result.provenance).toEqual({
      generationMode: "mock",
      evidenceMode: "cached-demo",
      degraded: true,
    });
  });

  it("does not promote every domain merely because web snippets were available", () => {
    const result = mockVerdict(
      "Visa travel assistant",
      "Students",
      { degraded: true, hasWebEvidence: true },
      {
        idea: "Visa travel assistant",
        targetUser: "Students",
        evidenceKind: "claim",
        evidenceDirection: "untested",
      },
    );

    expect(result.assessment).toMatchObject({
      webEvidenceLevel: 1,
      profile: {
        customerProblem: 0,
        valueBehavior: 0,
        feasibility: 0,
        viability: 0,
        advantage: 0,
      },
    });
    expect(Object.values(result.assessment!.rationales).join(" ")).not.toContain("[W1]");
  });

  it("never turns an unclassified contradictory packet into a fallback PIVOT or KILL", () => {
    const result = mockVerdict(
      "A workflow contradicted by one paid pilot",
      "operations teams",
      { degraded: true },
      {
        idea: "A workflow contradicted by one paid pilot",
        targetUser: "operations teams",
        currentAlternative: "Manual spreadsheets",
        ventureStage: "explore",
        evidenceKind: "commitment",
        evidenceCount: 1,
        evidenceDirection: "contradicts",
        evidenceSummary: "One paid pilot rejected the current workflow hypothesis.",
      },
    );

    expect(result.verdict).toBe("TEST");
    expect(result.assessment).toMatchObject({ evidenceCap: 4, passedGates: 0 });
    expect(Object.values(result.assessment!.rationales).every((reason) => reason.startsWith("[NONE]"))).toBe(true);
  });
});

describe("deterministic combat grading", () => {
  it("keeps the legacy delta formula stable for v1 restoration", () => {
    expect(deltaFromScore(0)).toBe(-28);
    expect(deltaFromScore(7)).toBe(0);
    expect(deltaFromScore(10)).toBe(12);
  });

  it("moves a 46 entry score toward six 7/10 answers without artificial randomness", () => {
    const history = Array.from({ length: 6 }, () => ({
      agent: "Marcus VC",
      question: "Question",
      answer: "Answer",
      score: 7,
      critique: "Critique",
    }));

    // Final step lands one point higher than the mid-session cadence because
    // the closing argument counts as two observations.
    expect(scorePathFromHistory(46, history)).toEqual([46, 54, 58, 60, 62, 63, 65]);
  });

  it("moves toward the round evidence and can honestly hold at equilibrium", () => {
    expect(scoreAfterRound(46, [], 7)).toBe(54);
    expect(deltaAfterRound(46, [], 7)).toBe(8);
    expect(scoreAfterRound(70, [], 7)).toBe(70);
    expect(scoreAfterRound(70, [], 4)).toBe(60);
    expect(scoreAfterRound(100, [], 10)).toBe(100);
    expect(scoreAfterRound(0, [], 0)).toBe(0);
  });

  it("keeps the legacy survival-score seed clamped to 30-70", () => {
    const base = {
      pain: 5,
      differentiation: 5,
      feasibility: 5,
      substitutionResistance: 5,
      demoPotential: 5,
    };
    expect(startingScoreFromScorecard(base)).toBe(50);
    expect(
      startingScoreFromScorecard({ ...base, pain: 10, differentiation: 10, feasibility: 10, substitutionResistance: 10, demoPotential: 10 }),
    ).toBe(70);
    expect(
      startingScoreFromScorecard({ ...base, pain: 1, differentiation: 1, feasibility: 1, substitutionResistance: 1, demoPotential: 1 }),
    ).toBe(30);
  });

  it("keeps the legacy weighted helpers stable for v1 session restoration", () => {
    const mixed = {
      pain: 8,
      differentiation: 7,
      feasibility: 8,
      substitutionResistance: 6,
      demoPotential: 9,
    };
    expect(weightedScorecardScore(mixed)).toBeCloseTo(7.45, 8);
    expect(verdictFromScorecard(mixed)).toBe("PIVOT");
    expect(verdictFromScorecard({ ...mixed, differentiation: 8 })).toBe("BUILD");
    expect(
      verdictFromScorecard({
        pain: 4,
        differentiation: 5,
        feasibility: 4,
        substitutionResistance: 5,
        demoPotential: 5,
      }),
    ).toBe("PIVOT");
    expect(
      verdictFromScorecard({
        pain: 4,
        differentiation: 4,
        feasibility: 4,
        substitutionResistance: 4,
        demoPotential: 4,
      }),
    ).toBe("KILL");
  });

  it("rewards a specific, evidenced answer", () => {
    const answer =
      "Because I interviewed 12 F-1 students and compared Wanderlog with ChatGPT, " +
      "I can name the repeated visa and transit failure that 7 users hit before booking. " +
      "The first workflow checks that constraint before showing an itinerary.";
    const result = mockGrade(answer, []);

    expect(result.score).toBe(10);
  });

  it("penalizes an unsupported answer", () => {
    const result = mockGrade("Maybe users will like it.", []);

    expect(result.score).toBeLessThan(5);
  });

  it("cycles through a stable panel sequence", () => {
    expect(mockNextQuestion(0)).toEqual(mockNextQuestion(0));
    expect(mockNextQuestion(1).agent).not.toBe(mockNextQuestion(2).agent);
  });

  it("keeps deterministic Chinese verdicts, questions, and critiques in Chinese", () => {
    const verdict = mockVerdict(
      "一款帮助中国留学生检查签证限制的行程助手",
      "准备往返美国的中国留学生",
    );
    expect(verdict.brutalTruth).toMatch(/[\u4e00-\u9fff]/);
    expect(verdict.recommendedPivot).toMatch(/[\u4e00-\u9fff]/);
    expect(mockNextQuestion(0, "zh-CN").question).toMatch(/[\u4e00-\u9fff]/);
    expect(mockGrade("我们访谈了12名学生并记录问题。", [], "zh-CN").critique).toMatch(
      /[\u4e00-\u9fff]/,
    );
  });
});

describe("closing-argument weighting", () => {
  it("counts the final round as two observations", async () => {
    const { MAX_ROUNDS, scoreAfterRound } = await import("@/lib/types");
    const history = (length: number) =>
      Array.from({ length }, () => ({
        agent: "Marcus VC",
        question: "q",
        answer: "a",
        score: 7,
        critique: "c",
      }));

    // Mid-session round: one observation against the accumulated prior.
    expect(scoreAfterRound(70, history(1), 10)).toBe(78); // (70*3 + 100) / 4
    // Final round: same prior math but the observation is doubled.
    expect(scoreAfterRound(70, history(MAX_ROUNDS - 1), 10)).toBe(77); // (70*7 + 200) / 9
  });
});
