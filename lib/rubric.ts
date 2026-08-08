import {
  RUBRIC_VERSION,
  type BriefSnapshot,
  type EvidenceDirection,
  type EvidenceDomain,
  type EvidenceLevel,
  type FounderEvidenceKind,
  type Scorecard,
  type VentureAssessment,
  type VentureEvidenceProfile,
  type VentureEvidenceRationales,
  type VentureStage,
  type Verdict,
} from "./types";

export const EVIDENCE_DOMAINS: EvidenceDomain[] = [
  "customerProblem",
  "valueBehavior",
  "feasibility",
  "viability",
  "advantage",
];

export const EVIDENCE_KIND_LEVEL: Record<FounderEvidenceKind, EvidenceLevel> = {
  claim: 0,
  secondary: 1,
  interview: 2,
  behavior: 3,
  commitment: 4,
};

// These are PitchSlayer's versioned operating gates, not thresholds published
// or endorsed by IDEO, NSF, Strategyzer, Berkeley, or any model provider.
export const STAGE_REQUIREMENTS: Record<VentureStage, VentureEvidenceProfile> = {
  explore: {
    customerProblem: 2,
    valueBehavior: 1,
    feasibility: 1,
    viability: 1,
    advantage: 1,
  },
  validate: {
    customerProblem: 2,
    valueBehavior: 3,
    feasibility: 2,
    viability: 2,
    advantage: 1,
  },
  commit: {
    customerProblem: 3,
    valueBehavior: 4,
    feasibility: 3,
    viability: 3,
    advantage: 2,
  },
};

export interface NormalizedBrief extends BriefSnapshot {
  currentAlternative: string;
  ventureStage: VentureStage;
  evidenceKind: FounderEvidenceKind;
  evidenceCount: number;
  evidenceDirection: EvidenceDirection;
  evidenceSummary: string;
}

export function normalizeBrief(brief: BriefSnapshot): NormalizedBrief {
  return {
    idea: brief.idea,
    targetUser: brief.targetUser,
    currentAlternative: brief.currentAlternative ?? "",
    ventureStage: brief.ventureStage ?? "explore",
    evidenceKind: brief.evidenceKind ?? "claim",
    evidenceCount: brief.evidenceCount ?? 0,
    evidenceDirection: brief.evidenceDirection ?? "untested",
    evidenceSummary: brief.evidenceSummary ?? "",
  };
}

function clampLevel(value: number, cap: EvidenceLevel): EvidenceLevel {
  const normalized = Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(0, Math.min(cap, normalized)) as EvidenceLevel;
}

export function capEvidenceProfile(
  profile: Record<EvidenceDomain, number>,
  cap: EvidenceLevel,
): VentureEvidenceProfile {
  return Object.fromEntries(
    EVIDENCE_DOMAINS.map((domain) => [domain, clampLevel(profile[domain], cap)]),
  ) as VentureEvidenceProfile;
}

function citedEvidenceCap(
  rationale: string,
  founderEvidenceLevel: EvidenceLevel,
  webEvidenceLevel: 0 | 1,
): EvidenceLevel {
  const referenceBlock = rationale.match(/^\[([^\]]+)\]/)?.[1] ?? "NONE";
  const references = referenceBlock.split(",").map((reference) => reference.trim());
  let cap: EvidenceLevel = 0;
  if (references.includes("F1")) cap = founderEvidenceLevel;
  if (references.some((reference) => /^W[1-8]$/.test(reference))) {
    cap = Math.max(cap, webEvidenceLevel) as EvidenceLevel;
  }
  return cap;
}

export function evidenceCapsByDomain(options: {
  rationales: VentureEvidenceRationales;
  founderEvidenceLevel: EvidenceLevel;
  webEvidenceLevel: 0 | 1;
}): VentureEvidenceProfile {
  return Object.fromEntries(
    EVIDENCE_DOMAINS.map((domain) => [
      domain,
      citedEvidenceCap(
        options.rationales[domain],
        options.founderEvidenceLevel,
        options.webEvidenceLevel,
      ),
    ]),
  ) as VentureEvidenceProfile;
}

export function capEvidenceProfileByReferences(options: {
  profile: Record<EvidenceDomain, number>;
  rationales: VentureEvidenceRationales;
  founderEvidenceLevel: EvidenceLevel;
  webEvidenceLevel: 0 | 1;
}): VentureEvidenceProfile {
  const domainEvidenceCaps = evidenceCapsByDomain(options);
  return Object.fromEntries(
    EVIDENCE_DOMAINS.map((domain) => [
      domain,
      clampLevel(options.profile[domain], domainEvidenceCaps[domain]),
    ]),
  ) as VentureEvidenceProfile;
}

export function decisionFor(
  profile: VentureEvidenceProfile,
  stage: VentureStage,
  direction: EvidenceDirection,
  domainEvidenceCaps: VentureEvidenceProfile,
): Verdict {
  const requirements = STAGE_REQUIREMENTS[stage];
  const allPassed = EVIDENCE_DOMAINS.every(
    (domain) => profile[domain] >= requirements[domain],
  );
  const failedDomains = EVIDENCE_DOMAINS.filter(
    (domain) => profile[domain] < requirements[domain],
  );
  const failedCriticalDomains = failedDomains.filter(
    (domain) =>
      domain === "customerProblem" || domain === "valueBehavior" || domain === "feasibility",
  );
  const hasE4CriticalCounterEvidence = failedCriticalDomains.some(
    (domain) => domainEvidenceCaps[domain] >= 4,
  );
  const hasE3FailedGateCounterEvidence = failedDomains.some(
    (domain) => domainEvidenceCaps[domain] >= 3,
  );

  // KILL is deliberately rare. It means stop the current hypothesis, and is
  // only available when the same failed critical domain cites E4 counter-evidence.
  if (direction === "contradicts" && hasE4CriticalCounterEvidence) return "KILL";
  // PIVOT also requires a failed gate to cite observed E3+ counter-evidence.
  // Unrelated high-grade evidence cannot be borrowed by another domain.
  if (direction === "contradicts" && hasE3FailedGateCounterEvidence) return "PIVOT";
  // Mixed or untested evidence never authorizes BUILD even when levels are high.
  if (direction === "supports" && allPassed) return "BUILD";
  return "TEST";
}

export function robustnessFor(
  decision: Verdict,
  profile: VentureEvidenceProfile,
  stage: VentureStage,
  direction: EvidenceDirection,
  domainEvidenceCaps: VentureEvidenceProfile,
): "stable" | "sensitive" {
  return EVIDENCE_DOMAINS.some((domain) => {
    if (profile[domain] > 0) {
      const downgradedProfile = {
        ...profile,
        [domain]: (profile[domain] - 1) as EvidenceLevel,
      };
      if (decisionFor(downgradedProfile, stage, direction, domainEvidenceCaps) !== decision) {
        return true;
      }
    }
    if (domainEvidenceCaps[domain] > 0) {
      const downgradedCaps = {
        ...domainEvidenceCaps,
        [domain]: (domainEvidenceCaps[domain] - 1) as EvidenceLevel,
      };
      if (decisionFor(profile, stage, direction, downgradedCaps) !== decision) return true;
    }
    return false;
  })
    ? "sensitive"
    : "stable";
}

export function buildVentureAssessment(options: {
  brief: BriefSnapshot;
  rawProfile: Record<EvidenceDomain, number>;
  rationales: VentureEvidenceRationales;
  hasWebEvidence: boolean;
}): { assessment: VentureAssessment; verdict: Verdict } {
  const brief = normalizeBrief(options.brief);
  const founderEvidenceLevel = EVIDENCE_KIND_LEVEL[brief.evidenceKind];
  const webEvidenceLevel: 0 | 1 = options.hasWebEvidence ? 1 : 0;
  const evidenceCap = Math.max(founderEvidenceLevel, webEvidenceLevel) as EvidenceLevel;
  // The global ceiling says what the strongest supplied source could support.
  // Each domain is capped again by the sources its own rationale cites. A model
  // cannot cite [NONE] or a web snippet and borrow an unrelated E4 founder
  // declaration to promote that domain.
  const profile = capEvidenceProfileByReferences({
    profile: options.rawProfile,
    rationales: options.rationales,
    founderEvidenceLevel,
    webEvidenceLevel,
  });
  const domainEvidenceCaps = evidenceCapsByDomain({
    rationales: options.rationales,
    founderEvidenceLevel,
    webEvidenceLevel,
  });
  const requirements = STAGE_REQUIREMENTS[brief.ventureStage];
  const gateResults = EVIDENCE_DOMAINS.map((domain) => ({
    domain,
    requiredLevel: requirements[domain],
    observedLevel: profile[domain],
    passed: profile[domain] >= requirements[domain],
  }));
  const passedGates = gateResults.filter((gate) => gate.passed).length;
  const totalGates = gateResults.length;
  const readiness = Math.round((passedGates / totalGates) * 100);
  const verdict = decisionFor(
    profile,
    brief.ventureStage,
    brief.evidenceDirection,
    domainEvidenceCaps,
  );

  return {
    verdict,
    assessment: {
      rubricVersion: RUBRIC_VERSION,
      stage: brief.ventureStage,
      founderEvidenceLevel,
      webEvidenceLevel,
      evidenceCap,
      evidenceDirection: brief.evidenceDirection,
      evidenceCount: brief.evidenceCount,
      profile,
      rationales: options.rationales,
      gateResults,
      passedGates,
      totalGates,
      readiness,
      robustness: robustnessFor(
        verdict,
        profile,
        brief.ventureStage,
        brief.evidenceDirection,
        domainEvidenceCaps,
      ),
    },
  };
}

// Temporary transport projection for pre-v3 code paths and saved exports.
// New UI and verdict logic read VentureAssessment directly; these numbers do
// not drive BUILD/TEST/PIVOT/KILL.
export function compatibilityScorecard(profile: VentureEvidenceProfile): Scorecard {
  return {
    pain: profile.customerProblem * 2,
    differentiation: profile.advantage * 2,
    feasibility: profile.feasibility * 2,
    substitutionResistance: profile.viability * 2,
    demoPotential: profile.valueBehavior * 2,
  };
}

export function compatibilityRationales(
  rationales: VentureEvidenceRationales,
): Record<keyof Scorecard, string> {
  return {
    pain: rationales.customerProblem,
    differentiation: rationales.advantage,
    feasibility: rationales.feasibility,
    substitutionResistance: rationales.viability,
    demoPotential: rationales.valueBehavior,
  };
}
