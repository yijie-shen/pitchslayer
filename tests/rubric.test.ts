import { describe, expect, it } from "vitest";
import { buildVentureAssessment, EVIDENCE_DOMAINS } from "@/lib/rubric";
import type {
  BriefSnapshot,
  EvidenceDomain,
  VentureEvidenceRationales,
} from "@/lib/types";

const rawMaximum = Object.fromEntries(
  EVIDENCE_DOMAINS.map((domain) => [domain, 4]),
) as Record<EvidenceDomain, number>;

function assess(
  brief: BriefSnapshot,
  rawProfile: Record<EvidenceDomain, number> = rawMaximum,
  hasWebEvidence = false,
  rationaleOverrides: Partial<VentureEvidenceRationales> = {},
) {
  const reference = brief.evidenceKind && brief.evidenceKind !== "claim"
    ? "[F1]"
    : hasWebEvidence
      ? "[W1]"
      : "[NONE]";
  const rationales = Object.fromEntries(
    EVIDENCE_DOMAINS.map((domain) => [
      domain,
      rationaleOverrides[domain] ?? `${reference} Evidence rationale for ${domain}.`,
    ]),
  ) as VentureEvidenceRationales;
  return buildVentureAssessment({ brief, rawProfile, rationales, hasWebEvidence });
}

describe("venture evidence rubric", () => {
  it("caps every domain at the strongest declared evidence level", () => {
    const interview = assess({
      idea: "A founder rehearsal tool",
      targetUser: "first-time founders",
      evidenceKind: "interview",
      evidenceCount: 100,
      evidenceDirection: "supports",
    });

    expect(interview.assessment).toMatchObject({
      founderEvidenceLevel: 2,
      webEvidenceLevel: 0,
      evidenceCap: 2,
      evidenceCount: 100,
      profile: Object.fromEntries(EVIDENCE_DOMAINS.map((domain) => [domain, 2])),
    });

    const webOnly = assess(
      {
        idea: "A founder rehearsal tool",
        targetUser: "first-time founders",
        evidenceKind: "claim",
        evidenceDirection: "untested",
      },
      rawMaximum,
      true,
    );
    expect(webOnly.assessment).toMatchObject({
      founderEvidenceLevel: 0,
      webEvidenceLevel: 1,
      evidenceCap: 1,
      profile: Object.fromEntries(EVIDENCE_DOMAINS.map((domain) => [domain, 1])),
    });
  });

  it("caps each domain by the evidence references cited for that domain", () => {
    const result = assess(
      {
        idea: "A workflow with one paid pilot",
        targetUser: "first-time founders",
        evidenceKind: "commitment",
        evidenceCount: 1,
        evidenceDirection: "supports",
      },
      rawMaximum,
      true,
      {
        customerProblem: "[F1] The paid pilot directly supports this domain.",
        valueBehavior: "[W1] Only a web snippet supports this domain.",
        feasibility: "[NONE] No delivery evidence was supplied.",
      },
    );

    expect(result.assessment).toMatchObject({
      evidenceCap: 4,
      profile: {
        customerProblem: 4,
        valueBehavior: 1,
        feasibility: 0,
      },
    });
  });

  it("applies stricter non-compensatory gates as the venture stage advances", () => {
    const profile = Object.fromEntries(
      EVIDENCE_DOMAINS.map((domain) => [domain, 2]),
    ) as Record<EvidenceDomain, number>;
    const base = {
      idea: "A founder rehearsal tool",
      targetUser: "first-time founders",
      evidenceKind: "behavior" as const,
      evidenceDirection: "supports" as const,
    };

    const explore = assess({ ...base, ventureStage: "explore" }, profile);
    const validate = assess({ ...base, ventureStage: "validate" }, profile);
    const commit = assess({ ...base, ventureStage: "commit" }, profile);

    expect(explore).toMatchObject({
      verdict: "BUILD",
      assessment: { passedGates: 5, readiness: 100 },
    });
    expect(validate).toMatchObject({
      verdict: "TEST",
      assessment: { passedGates: 4, readiness: 80 },
    });
    expect(commit).toMatchObject({
      verdict: "TEST",
      assessment: { passedGates: 1, readiness: 20 },
    });
  });

  it("returns TEST rather than a negative verdict when evidence is missing", () => {
    const result = assess({
      idea: "A persuasive but untested founder claim",
      targetUser: "first-time founders",
      evidenceKind: "claim",
      evidenceDirection: "untested",
    });

    expect(result).toMatchObject({
      verdict: "TEST",
      assessment: {
        evidenceCap: 0,
        passedGates: 0,
        readiness: 0,
        profile: Object.fromEntries(EVIDENCE_DOMAINS.map((domain) => [domain, 0])),
      },
    });
  });

  it("requires observed counter-evidence for PIVOT and commitment evidence for KILL", () => {
    const failedProblemProfile: Record<EvidenceDomain, number> = {
      customerProblem: 1,
      valueBehavior: 3,
      feasibility: 3,
      viability: 3,
      advantage: 3,
    };
    const base = {
      idea: "A hypothesis contradicted by observed customer behavior",
      targetUser: "first-time founders",
      ventureStage: "explore" as const,
      evidenceDirection: "contradicts" as const,
    };

    expect(
      assess({ ...base, evidenceKind: "behavior" }, failedProblemProfile),
    ).toMatchObject({
      verdict: "PIVOT",
      assessment: { founderEvidenceLevel: 3, evidenceCap: 3 },
    });
    expect(
      assess({ ...base, evidenceKind: "commitment" }, failedProblemProfile),
    ).toMatchObject({
      verdict: "KILL",
      assessment: { founderEvidenceLevel: 4, evidenceCap: 4 },
    });
  });

  it("does not borrow unrelated high-grade evidence for a negative decision", () => {
    const result = assess(
      {
        idea: "A hypothesis with one unrelated paid commitment",
        targetUser: "first-time founders",
        ventureStage: "explore",
        evidenceKind: "commitment",
        evidenceDirection: "contradicts",
      },
      {
        customerProblem: 0,
        valueBehavior: 0,
        feasibility: 0,
        viability: 4,
        advantage: 0,
      },
      false,
      {
        customerProblem: "[NONE] No counter-evidence was supplied for this failed gate.",
        valueBehavior: "[NONE] No counter-evidence was supplied for this failed gate.",
        feasibility: "[NONE] No counter-evidence was supplied for this failed gate.",
        viability: "[F1] One economic commitment concerns only the viability domain.",
        advantage: "[NONE] No counter-evidence was supplied for this failed gate.",
      },
    );

    expect(result).toMatchObject({
      verdict: "TEST",
      assessment: { evidenceCap: 4, passedGates: 1 },
    });
  });

  it("authorizes BUILD only when the evidence direction explicitly supports the hypothesis", () => {
    const base = {
      idea: "A fully gated founder workflow",
      targetUser: "first-time founders",
      ventureStage: "explore" as const,
      evidenceKind: "behavior" as const,
    };

    expect(assess({ ...base, evidenceDirection: "supports" })).toMatchObject({ verdict: "BUILD" });
    expect(assess({ ...base, evidenceDirection: "mixed" })).toMatchObject({ verdict: "TEST" });
    expect(assess({ ...base, evidenceDirection: "untested" })).toMatchObject({ verdict: "TEST" });
  });

  it("derives readiness only from passed stage gates", () => {
    const result = assess(
      {
        idea: "A partially validated founder workflow",
        targetUser: "first-time founders",
        ventureStage: "validate",
        evidenceKind: "behavior",
        evidenceDirection: "supports",
      },
      {
        customerProblem: 2,
        valueBehavior: 3,
        feasibility: 1,
        viability: 2,
        advantage: 0,
      },
    );

    expect(result.assessment).toMatchObject({
      passedGates: 3,
      totalGates: 5,
      readiness: 60,
    });
    expect(result.assessment.gateResults).toEqual([
      { domain: "customerProblem", requiredLevel: 2, observedLevel: 2, passed: true },
      { domain: "valueBehavior", requiredLevel: 3, observedLevel: 3, passed: true },
      { domain: "feasibility", requiredLevel: 2, observedLevel: 1, passed: false },
      { domain: "viability", requiredLevel: 2, observedLevel: 2, passed: true },
      { domain: "advantage", requiredLevel: 1, observedLevel: 0, passed: false },
    ]);
  });

  it("marks threshold-bound decisions sensitive and buffered decisions stable", () => {
    const base = {
      idea: "A founder rehearsal tool",
      targetUser: "first-time founders",
      ventureStage: "explore" as const,
      evidenceDirection: "supports" as const,
    };
    const thresholdBound = assess(
      { ...base, evidenceKind: "interview" },
      {
        customerProblem: 2,
        valueBehavior: 1,
        feasibility: 1,
        viability: 1,
        advantage: 1,
      },
    );
    const buffered = assess(
      { ...base, evidenceKind: "behavior" },
      {
        customerProblem: 3,
        valueBehavior: 3,
        feasibility: 3,
        viability: 3,
        advantage: 3,
      },
    );

    expect(thresholdBound).toMatchObject({
      verdict: "BUILD",
      assessment: { robustness: "sensitive" },
    });
    expect(buffered).toMatchObject({
      verdict: "BUILD",
      assessment: { robustness: "stable" },
    });
  });
});
