export type Verdict = "BUILD" | "PIVOT" | "KILL";

export interface BriefSnapshot {
  idea: string;
  targetUser: string;
}

export type GenerationMode = "mock" | "live";
export type EvidenceMode = "cached-demo" | "live-search";
export type AIProvider = "anthropic" | "deepseek";

export interface Provenance {
  generationMode: GenerationMode;
  evidenceMode: EvidenceMode;
  degraded: boolean;
  provider?: AIProvider;
  model?: string;
}

export interface ApiError {
  code:
    | "INVALID_JSON"
    | "INVALID_REQUEST"
    | "PAYLOAD_TOO_LARGE"
    | "UNSUPPORTED_MEDIA_TYPE"
    | "CROSS_SITE_REQUEST"
    | "SERVER_MISCONFIGURED"
    | "INVALID_SESSION"
    | "SESSION_COMPLETE"
    | "INVALID_RESPONSE"
    | "NETWORK_ERROR"
    | "RATE_LIMITED"
    | "TIMEOUT";
  message: string;
  retryable: boolean;
  field?: string;
}

export interface EvidenceItem {
  title: string;
  url: string;
  claim: string;
  sourceType: "competitor" | "forum" | "substitute" | "pricing";
}

export interface Scorecard {
  pain: number;
  differentiation: number;
  feasibility: number;
  substitutionResistance: number;
  demoPotential: number;
}

export type ScorecardKey = keyof Scorecard;
export type ScoreRationales = Record<ScorecardKey, string>;

export type VerdictRequest = BriefSnapshot;

export interface VerdictResult {
  // Server-generated anonymous id that groups one verdict with its defense run.
  // Optional so stored sessions and mock fixtures from before telemetry v2 remain valid.
  runId?: string;
  // Signed server state that binds the brief, evidence, score, and defense run.
  // Optional only for legacy stored sessions and deterministic fixtures.
  sessionToken?: string;
  provenance: Provenance;
  verdict: Verdict;
  brutalTruth: string;
  scorecard: Scorecard;
  // Optional for legacy browser snapshots. New live and mock verdicts include
  // one auditable reason per dimension.
  scoreRationales?: ScoreRationales;
  evidence: EvidenceItem[];
  recommendedPivot: string;
}

export interface SessionContextV1 {
  version: 1;
  brief: BriefSnapshot;
  verdict: VerdictResult;
  provenance: Provenance;
}

export interface QA {
  agent: string;
  question: string;
  answer: string;
  score: number;
  critique: string;
}

export interface PanelQuestion {
  agent: string;
  question: string;
}

export interface CombatRequest extends BriefSnapshot {
  runId?: string;
  currentScore?: number;
  history: QA[];
  pendingQuestion?: PanelQuestion;
  answer?: string;
  // Evidence from the validated verdict, forwarded so live questioning
  // stays grounded in the same sources the user saw.
  evidence?: EvidenceItem[];
  sessionToken?: string;
}

export interface CombatResponse {
  provenance: Provenance;
  sessionToken?: string;
  graded?: { score: number; critique: string; delta: number };
  next?: PanelQuestion;
  done: boolean;
}

export interface SessionVerificationRequest extends BriefSnapshot {
  runId?: string;
  currentScore: number;
  history: QA[];
  pendingQuestion?: PanelQuestion;
  evidence?: EvidenceItem[];
  sessionToken?: string;
  completed: boolean;
}

export interface SessionVerificationResponse {
  valid: true;
  provenance: Provenance;
}

export type ThreadItem =
  | { id: string; kind: "question"; agent: string; text: string }
  | { id: string; kind: "answer"; text: string }
  | { id: string; kind: "critique"; score: number; delta: number; text: string };

export const AGENTS = ["Marcus VC", "Priya Customer", "Dev PM"] as const;
export const MAX_ROUNDS = 6;
export const SCORE_MODEL = "weighted-v2" as const;
export const RUBRIC_VERSION = "verdict-rubric-2026-08-03" as const;

export const SCORECARD_WEIGHTS: Record<ScorecardKey, number> = {
  pain: 0.25,
  differentiation: 0.25,
  feasibility: 0.2,
  substitutionResistance: 0.2,
  demoPotential: 0.1,
};

export type ScoreModel = typeof SCORE_MODEL | "legacy-v1";

export function weightedScorecardScore(scorecard: Scorecard): number {
  return (Object.keys(SCORECARD_WEIGHTS) as ScorecardKey[]).reduce(
    (total, key) => total + scorecard[key] * SCORECARD_WEIGHTS[key],
    0,
  );
}

export function verdictFromScorecard(scorecard: Scorecard): Verdict {
  const overall = weightedScorecardScore(scorecard);
  if (overall >= 7.5) return "BUILD";
  if (overall >= 4.5) return "PIVOT";
  return "KILL";
}

// Kept only to restore v1 browser snapshots and legacy unsigned clients.
export function deltaFromScore(score: number): number {
  return (score - 7) * 4;
}

// The defense starts where the verdict left you: a strong scorecard walks in
// near the top band, a KILL walks in with ground to recover. Clamped so every
// session has both headroom (win points) and risk (lose the room).
export function startingScoreFromScorecard(scorecard: Scorecard): number {
  return Math.max(30, Math.min(70, Math.round(weightedScorecardScore(scorecard) * 10)));
}

function clampPanelScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function scoreBeforeRound(currentScore: number | undefined, history: QA[]): number {
  if (currentScore !== undefined) return clampPanelScore(currentScore);
  return history.reduce(
    (total, item) => clampPanelScore(total + deltaFromScore(item.score)),
    100,
  );
}

// The verdict enters as two prior observations. Each defense answer adds one
// observation on the same 0-100 scale, so repeated 7/10 answers move a weak
// entry score toward 70 without inventing random movement. The final round is
// the closing argument and counts as two observations, so the finale can still
// move the needle after five rounds of accumulated prior weight.
export function roundObservationWeight(historyLength: number): number {
  return historyLength + 1 >= MAX_ROUNDS ? 2 : 1;
}

export function scoreAfterRound(
  currentScore: number | undefined,
  history: QA[],
  roundScore: number,
): number {
  const before = scoreBeforeRound(currentScore, history);
  const priorWeight = history.length + 2;
  const roundWeight = roundObservationWeight(history.length);
  return clampPanelScore(
    (before * priorWeight + roundScore * 10 * roundWeight) / (priorWeight + roundWeight),
  );
}

export function deltaAfterRound(
  currentScore: number | undefined,
  history: QA[],
  roundScore: number,
): number {
  return scoreAfterRound(currentScore, history, roundScore) - scoreBeforeRound(currentScore, history);
}

export function scorePathFromHistory(
  entryScore: number,
  history: QA[],
  model: ScoreModel = SCORE_MODEL,
): number[] {
  const path = [clampPanelScore(entryScore)];
  history.forEach((item, index) => {
    const current = path[path.length - 1];
    path.push(
      model === "legacy-v1"
        ? clampPanelScore(current + deltaFromScore(item.score))
        : scoreAfterRound(current, history.slice(0, index), item.score),
    );
  });
  return path;
}

// Legacy helper retained for older validation/tests and unsigned callers.
export function finalScoreAfterGrade(
  currentScore: number | undefined,
  history: QA[],
  delta: number,
): number {
  const scoreBeforeRound =
    currentScore ??
    history.reduce(
      (total, item) => Math.max(0, Math.min(100, total + deltaFromScore(item.score))),
      100,
    );
  return Math.max(0, Math.min(100, scoreBeforeRound + delta));
}
