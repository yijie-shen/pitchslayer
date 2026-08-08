import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { normalizeBrief } from "./rubric";
import {
  RUBRIC_VERSION,
  SCORE_MODEL,
  type BriefSnapshot,
  type EvidenceItem,
  type PanelQuestion,
  type Provenance,
  type QA,
} from "./types";
import type { InterrogationStyle } from "./interrogation-style";

// Accepted risk: tokens are stateless, so a client can replay an older round's
// token (within the TTL) to re-answer that round. Fine for a self-rehearsal
// tool; add a server-side nonce or monotonic round counter before any
// competitive feature (leaderboards, Beat-the-Bot) trusts these scores.
const TOKEN_VERSION = 3;
const LEGACY_TOKEN_VERSION = 2;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const DEV_SECRET = "pitchslayer-local-session-secret-not-for-production";

export interface SessionBinding {
  runId: string;
  brief: BriefSnapshot;
  evidence?: EvidenceItem[];
  currentScore: number;
  history: QA[];
  pending?: PanelQuestion;
  style: InterrogationStyle;
  completed: boolean;
  provenance?: Provenance;
  rubricVersion?: string;
  scoreModel?: string;
}

interface SessionClaims {
  v: typeof TOKEN_VERSION | typeof LEGACY_TOKEN_VERSION;
  runId: string;
  briefHash: string;
  evidenceHash: string;
  evidence: EvidenceItem[];
  score: number;
  historyHash: string;
  round: number;
  lastGradeScore?: number;
  pendingHash: string;
  evidenceMode: "cached-demo" | "live-search";
  style: InterrogationStyle;
  completed: boolean;
  provenance: Provenance;
  rubricVersion?: string;
  scoreModel?: string;
  iat: number;
  exp: number;
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, stableValue(item)]),
    );
  }
  return value;
}

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(stableValue(value))).digest("base64url");
}

function signingSecret(): string {
  const configured = process.env.SESSION_SIGNING_SECRET?.trim();
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SIGNING_SECRET must contain at least 32 characters in production.");
  }
  return DEV_SECRET;
}

export function assertSessionSigningConfigured(): void {
  void signingSecret();
}

function claimsFor(binding: SessionBinding, nowMs: number): SessionClaims {
  const evidence = binding.evidence ?? [];
  const provenance = binding.provenance ?? {
    generationMode: "mock" as const,
    evidenceMode: binding.evidence ? ("live-search" as const) : ("cached-demo" as const),
    degraded: false,
  };
  return {
    v: TOKEN_VERSION,
    runId: binding.runId,
    briefHash: digest(normalizeBrief(binding.brief)),
    evidenceHash: digest(evidence),
    evidence,
    score: binding.currentScore,
    historyHash: digest(binding.history),
    round: binding.history.length,
    ...(binding.history.length > 0
      ? { lastGradeScore: binding.history[binding.history.length - 1].score }
      : {}),
    pendingHash: digest(binding.pending ?? null),
    evidenceMode: binding.evidence ? "live-search" : "cached-demo",
    style: binding.style,
    completed: binding.completed,
    provenance,
    rubricVersion: binding.rubricVersion ?? RUBRIC_VERSION,
    scoreModel: binding.scoreModel ?? SCORE_MODEL,
    iat: nowMs,
    exp: nowMs + TOKEN_TTL_MS,
  };
}

function signature(payload: string): string {
  return createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

function sameText(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function isClaims(value: unknown): value is SessionClaims {
  if (!value || typeof value !== "object") return false;
  const claims = value as Partial<SessionClaims>;
  return (
    (claims.v === TOKEN_VERSION || claims.v === LEGACY_TOKEN_VERSION) &&
    typeof claims.runId === "string" &&
    typeof claims.briefHash === "string" &&
    typeof claims.evidenceHash === "string" &&
    Array.isArray(claims.evidence) &&
    claims.evidence.length <= 8 &&
    claims.evidence.every(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof item.title === "string" &&
        typeof item.claim === "string" &&
        typeof item.url === "string" &&
        (item.sourceType === "competitor" ||
          item.sourceType === "forum" ||
          item.sourceType === "substitute" ||
          item.sourceType === "pricing"),
    ) &&
    Number.isInteger(claims.score) &&
    typeof claims.historyHash === "string" &&
    Number.isInteger(claims.round) &&
    (claims.lastGradeScore === undefined || Number.isInteger(claims.lastGradeScore)) &&
    typeof claims.pendingHash === "string" &&
    (claims.evidenceMode === "cached-demo" || claims.evidenceMode === "live-search") &&
    (claims.style === "hardline" || claims.style === "socratic") &&
    typeof claims.completed === "boolean" &&
    typeof claims.provenance === "object" &&
    claims.provenance !== null &&
    (claims.provenance.generationMode === "mock" || claims.provenance.generationMode === "live") &&
    (claims.provenance.evidenceMode === "cached-demo" ||
      claims.provenance.evidenceMode === "live-search") &&
    typeof claims.provenance.degraded === "boolean" &&
    (claims.provenance.provider === undefined ||
      claims.provenance.provider === "anthropic" ||
      claims.provenance.provider === "deepseek") &&
    (claims.provenance.model === undefined ||
      (typeof claims.provenance.model === "string" && claims.provenance.model.length <= 120)) &&
    (claims.v === LEGACY_TOKEN_VERSION ||
      (typeof claims.rubricVersion === "string" &&
        claims.rubricVersion.length > 0 &&
        claims.rubricVersion.length <= 120)) &&
    (claims.v === LEGACY_TOKEN_VERSION ||
      (typeof claims.scoreModel === "string" &&
        claims.scoreModel.length > 0 &&
        claims.scoreModel.length <= 120)) &&
    typeof claims.iat === "number" &&
    typeof claims.exp === "number"
  );
}

export function issueSessionToken(binding: SessionBinding, nowMs = Date.now()): string {
  const payload = Buffer.from(JSON.stringify(claimsFor(binding, nowMs))).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function verifySessionToken(
  token: string | undefined,
  binding: SessionBinding,
  nowMs = Date.now(),
): boolean {
  return sessionTokenFailureReason(token, binding, nowMs) === null;
}

export type SessionTokenFailureReason =
  | "missing"
  | "invalid-signature-or-claims"
  | "run-id"
  | "brief"
  | "evidence"
  | "score"
  | "history"
  | "round"
  | "last-grade-score"
  | "pending"
  | "evidence-mode"
  | "style"
  | "completed"
  | "provenance";

export function sessionTokenFailureReason(
  token: string | undefined,
  binding: SessionBinding,
  nowMs = Date.now(),
): SessionTokenFailureReason | null {
  if (!token) return "missing";
  const parsed = readClaims(token, nowMs);
  if (!parsed) return "invalid-signature-or-claims";

  const expected = claimsFor(binding, parsed.iat);
  if (parsed.runId !== expected.runId) return "run-id";
  // v2 predates the structured evidence packet and hashed only the two brief
  // fields that existed then. Accept it for its remaining 12-hour TTL while
  // v3 binds every normalized field.
  const expectedBriefHash =
    parsed.v === LEGACY_TOKEN_VERSION
      ? digest({ idea: binding.brief.idea, targetUser: binding.brief.targetUser })
      : expected.briefHash;
  if (parsed.briefHash !== expectedBriefHash) return "brief";
  if (parsed.evidenceHash !== expected.evidenceHash) return "evidence";
  if (parsed.score !== expected.score) return "score";
  if (parsed.historyHash !== expected.historyHash) return "history";
  if (parsed.round !== expected.round) return "round";
  if (parsed.lastGradeScore !== expected.lastGradeScore) return "last-grade-score";
  if (parsed.pendingHash !== expected.pendingHash) return "pending";
  if (parsed.evidenceMode !== expected.evidenceMode) return "evidence-mode";
  if (parsed.style !== expected.style) return "style";
  if (parsed.completed !== expected.completed) return "completed";
  if (
    binding.provenance &&
    (parsed.provenance.generationMode !== expected.provenance.generationMode ||
      parsed.provenance.evidenceMode !== expected.provenance.evidenceMode ||
      parsed.provenance.degraded !== expected.provenance.degraded ||
      parsed.provenance.provider !== expected.provenance.provider ||
      parsed.provenance.model !== expected.provenance.model)
  ) {
    return "provenance";
  }
  return null;
}

function readClaims(token: string | undefined, nowMs: number): SessionClaims | null {
  if (!token) return null;
  const [payload, providedSignature, extra] = token.split(".");
  if (!payload || !providedSignature || extra || !sameText(providedSignature, signature(payload))) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!isClaims(parsed) || parsed.exp < nowMs || parsed.iat > nowMs + 60_000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function inspectSessionToken(
  token: string | undefined,
  nowMs = Date.now(),
): {
  runId: string;
  round: number;
  lastGradeScore?: number;
  evidenceMode: "cached-demo" | "live-search";
  completed: boolean;
  provenance: Provenance;
  evidence: EvidenceItem[];
  rubricVersion: string;
  scoreModel: string;
} | null {
  const claims = readClaims(token, nowMs);
  if (!claims) return null;
  return {
    runId: claims.runId,
    round: claims.round,
    ...(claims.lastGradeScore !== undefined ? { lastGradeScore: claims.lastGradeScore } : {}),
    evidenceMode: claims.evidenceMode,
    completed: claims.completed,
    provenance: claims.provenance,
    evidence: claims.evidence,
    rubricVersion:
      claims.v === LEGACY_TOKEN_VERSION
        ? "legacy-weighted-v2"
        : claims.rubricVersion ?? RUBRIC_VERSION,
    scoreModel:
      claims.v === LEGACY_TOKEN_VERSION ? "weighted-v2" : claims.scoreModel ?? SCORE_MODEL,
  };
}

export function carrySessionDegradation(
  current: Provenance,
  token: string | undefined,
): Provenance {
  const previous = inspectSessionToken(token)?.provenance;
  return previous?.degraded ? { ...current, degraded: true } : current;
}
