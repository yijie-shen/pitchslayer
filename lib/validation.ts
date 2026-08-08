import {
  AGENTS,
  MAX_ROUNDS,
  RUBRIC_VERSION,
  type ApiError,
  type BriefSnapshot,
  type CombatRequest,
  type CombatResponse,
  type EvidenceItem,
  type EvidenceDirection,
  type EvidenceDomain,
  type EvidenceLevel,
  type FounderEvidenceKind,
  type NextExperiment,
  type PanelQuestion,
  type Provenance,
  type QA,
  type Scorecard,
  type ScoreRationales,
  type SessionContextV1,
  type SessionVerificationRequest,
  type SessionVerificationResponse,
  type VentureAssessment,
  type VentureEvidenceProfile,
  type VentureEvidenceRationales,
  type VentureStage,
  type VerdictRequest,
  type VerdictResult,
} from "./types";
import {
  capEvidenceProfileByReferences,
  compatibilityScorecard,
  decisionFor,
  EVIDENCE_DOMAINS,
  evidenceCapsByDomain,
  robustnessFor,
  STAGE_REQUIREMENTS,
} from "./rubric";

export const INPUT_LIMITS = {
  requestBytes: 64 * 1024,
  idea: 600,
  targetUser: 240,
  currentAlternative: 240,
  evidenceSummary: 800,
  answer: 2400,
  question: 1200,
  critique: 2000,
  scoreRationale: 320,
  evidenceTitle: 240,
  evidenceClaim: 480,
  // Live-search evidence is carried inside the signed token so combat never
  // has to trust or round-trip a client-reconstructed evidence object.
  sessionToken: 32 * 1024,
} as const;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: ApiError; status: number };

function success<T>(value: T): ValidationResult<T> {
  return { ok: true, value };
}

function failure(
  code: ApiError["code"],
  message: string,
  options: { status?: number; retryable?: boolean; field?: string } = {},
): ValidationResult<never> {
  return {
    ok: false,
    status: options.status ?? 400,
    error: {
      code,
      message,
      retryable: options.retryable ?? false,
      ...(options.field ? { field: options.field } : {}),
    },
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseText(
  value: unknown,
  field: string,
  max: number,
  options: { required?: boolean } = {},
): ValidationResult<string> {
  if (typeof value !== "string") {
    return failure("INVALID_REQUEST", `${field} must be a string.`, { field });
  }

  const normalized = value.trim();
  if (options.required && !normalized) {
    return failure("INVALID_REQUEST", `${field} is required.`, { field });
  }
  if (normalized.length > max) {
    return failure("PAYLOAD_TOO_LARGE", `${field} exceeds ${max} characters.`, {
      status: 413,
      field,
    });
  }
  return success(normalized);
}

function parseBrief(value: unknown): ValidationResult<BriefSnapshot> {
  if (!isRecord(value)) {
    return failure("INVALID_REQUEST", "Request body must be a JSON object.");
  }

  const idea = parseText(value.idea, "idea", INPUT_LIMITS.idea, { required: true });
  if (!idea.ok) return idea;

  const targetUser = parseText(
    value.targetUser === undefined ? "" : value.targetUser,
    "targetUser",
    INPUT_LIMITS.targetUser,
  );
  if (!targetUser.ok) return targetUser;

  const currentAlternative = parseText(
    value.currentAlternative === undefined ? "" : value.currentAlternative,
    "currentAlternative",
    INPUT_LIMITS.currentAlternative,
  );
  if (!currentAlternative.ok) return currentAlternative;

  const ventureStage: VentureStage = value.ventureStage === undefined ? "explore" : value.ventureStage as VentureStage;
  if (ventureStage !== "explore" && ventureStage !== "validate" && ventureStage !== "commit") {
    return failure("INVALID_REQUEST", "ventureStage is invalid.", { field: "ventureStage" });
  }

  const evidenceKind: FounderEvidenceKind =
    value.evidenceKind === undefined ? "claim" : value.evidenceKind as FounderEvidenceKind;
  if (
    evidenceKind !== "claim" &&
    evidenceKind !== "secondary" &&
    evidenceKind !== "interview" &&
    evidenceKind !== "behavior" &&
    evidenceKind !== "commitment"
  ) {
    return failure("INVALID_REQUEST", "evidenceKind is invalid.", { field: "evidenceKind" });
  }

  const evidenceDirection: EvidenceDirection =
    value.evidenceDirection === undefined
      ? "untested"
      : value.evidenceDirection as EvidenceDirection;
  if (
    evidenceDirection !== "untested" &&
    evidenceDirection !== "supports" &&
    evidenceDirection !== "mixed" &&
    evidenceDirection !== "contradicts"
  ) {
    return failure("INVALID_REQUEST", "evidenceDirection is invalid.", {
      field: "evidenceDirection",
    });
  }

  const evidenceCountValue = value.evidenceCount === undefined ? 0 : value.evidenceCount;
  if (
    !Number.isInteger(evidenceCountValue) ||
    (evidenceCountValue as number) < 0 ||
    (evidenceCountValue as number) > 10_000
  ) {
    return failure("INVALID_REQUEST", "evidenceCount must be an integer from 0 to 10000.", {
      field: "evidenceCount",
    });
  }
  const evidenceSummary = parseText(
    value.evidenceSummary === undefined ? "" : value.evidenceSummary,
    "evidenceSummary",
    INPUT_LIMITS.evidenceSummary,
  );
  if (!evidenceSummary.ok) return evidenceSummary;

  if (evidenceKind === "claim") {
    if (evidenceDirection !== "untested") {
      return failure(
        "INVALID_REQUEST",
        "An untested claim cannot declare a supportive or contradictory result.",
        { field: "evidenceDirection" },
      );
    }
  } else if ((evidenceCountValue as number) < 1 || !evidenceSummary.value) {
    return failure(
      "INVALID_REQUEST",
      "Evidence beyond a claim requires a data-point count and a short observed-result summary.",
      { field: (evidenceCountValue as number) < 1 ? "evidenceCount" : "evidenceSummary" },
    );
  }

  return success({
    idea: idea.value,
    targetUser: targetUser.value,
    currentAlternative: currentAlternative.value,
    ventureStage,
    evidenceKind,
    evidenceCount: evidenceCountValue as number,
    evidenceDirection,
    evidenceSummary: evidenceSummary.value,
  });
}

export async function readJsonBody(request: Request): Promise<ValidationResult<unknown>> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > INPUT_LIMITS.requestBytes) {
    return failure("PAYLOAD_TOO_LARGE", "Request body exceeds 64 KB.", { status: 413 });
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return failure("INVALID_JSON", "Request body could not be read.", {
      status: 400,
      retryable: true,
    });
  }

  if (new TextEncoder().encode(text).byteLength > INPUT_LIMITS.requestBytes) {
    return failure("PAYLOAD_TOO_LARGE", "Request body exceeds 64 KB.", { status: 413 });
  }

  try {
    return success(JSON.parse(text));
  } catch {
    return failure("INVALID_JSON", "Request body must contain valid JSON.");
  }
}

export function parseVerdictRequest(value: unknown): ValidationResult<VerdictRequest> {
  return parseBrief(value);
}

function parseAgent(value: unknown, field: string): ValidationResult<string> {
  const agent = parseText(value, field, 80, { required: true });
  if (!agent.ok) return agent;
  if (!(AGENTS as readonly string[]).includes(agent.value)) {
    return failure("INVALID_REQUEST", `${field} is not a valid panel member.`, { field });
  }
  return agent;
}

function parsePanelQuestion(value: unknown, field: string): ValidationResult<PanelQuestion> {
  if (!isRecord(value)) {
    return failure("INVALID_REQUEST", `${field} must be an object.`, { field });
  }
  const agent = parseAgent(value.agent, `${field}.agent`);
  if (!agent.ok) return agent;
  const question = parseText(value.question, `${field}.question`, INPUT_LIMITS.question, {
    required: true,
  });
  if (!question.ok) return question;
  return success({ agent: agent.value, question: question.value });
}

function parseScore(value: unknown, field: string): ValidationResult<number> {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 10) {
    return failure("INVALID_REQUEST", `${field} must be an integer from 0 to 10.`, { field });
  }
  return success(value as number);
}

function parseAnonymousId(value: unknown, field: string): ValidationResult<string> {
  const id = parseText(value, field, 64, { required: true });
  if (!id.ok) return id;
  if (!/^[\w-]{8,64}$/.test(id.value)) {
    return failure("INVALID_REQUEST", `${field} is invalid.`, { field });
  }
  return id;
}

function parseSessionToken(value: unknown, field: string): ValidationResult<string> {
  const token = parseText(value, field, INPUT_LIMITS.sessionToken, { required: true });
  if (!token.ok) return token;
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token.value)) {
    return failure("INVALID_SESSION", `${field} is invalid.`, { field });
  }
  return token;
}

function parseQA(value: unknown, index: number): ValidationResult<QA> {
  const field = `history[${index}]`;
  if (!isRecord(value)) {
    return failure("INVALID_REQUEST", `${field} must be an object.`, { field });
  }
  const agent = parseAgent(value.agent, `${field}.agent`);
  if (!agent.ok) return agent;
  const question = parseText(value.question, `${field}.question`, INPUT_LIMITS.question, {
    required: true,
  });
  if (!question.ok) return question;
  const answer = parseText(value.answer, `${field}.answer`, INPUT_LIMITS.answer, {
    required: true,
  });
  if (!answer.ok) return answer;
  const score = parseScore(value.score, `${field}.score`);
  if (!score.ok) return score;
  const critique = parseText(value.critique, `${field}.critique`, INPUT_LIMITS.critique, {
    required: true,
  });
  if (!critique.ok) return critique;
  return success({
    agent: agent.value,
    question: question.value,
    answer: answer.value,
    score: score.value,
    critique: critique.value,
  });
}

export function parseCombatRequest(value: unknown): ValidationResult<CombatRequest> {
  const brief = parseBrief(value);
  if (!brief.ok) return brief;
  if (!isRecord(value)) return failure("INVALID_REQUEST", "Request body must be an object.");

  if (!Array.isArray(value.history)) {
    return failure("INVALID_REQUEST", "history must be an array.", { field: "history" });
  }
  if (value.history.length > MAX_ROUNDS) {
    return failure("PAYLOAD_TOO_LARGE", `history cannot exceed ${MAX_ROUNDS} rounds.`, {
      status: 413,
      field: "history",
    });
  }

  const history: QA[] = [];
  for (let index = 0; index < value.history.length; index += 1) {
    const item = parseQA(value.history[index], index);
    if (!item.ok) return item;
    history.push(item.value);
  }

  const runId =
    value.runId === undefined ? undefined : parseAnonymousId(value.runId, "runId");
  if (runId && !runId.ok) return runId;
  const sessionToken =
    value.sessionToken === undefined
      ? undefined
      : parseSessionToken(value.sessionToken, "sessionToken");
  if (sessionToken && !sessionToken.ok) return sessionToken;

  let currentScore: number | undefined;
  if (value.currentScore !== undefined) {
    if (
      !Number.isInteger(value.currentScore) ||
      (value.currentScore as number) < 0 ||
      (value.currentScore as number) > 100
    ) {
      return failure("INVALID_REQUEST", "currentScore must be an integer from 0 to 100.", {
        field: "currentScore",
      });
    }
    currentScore = value.currentScore as number;
  }

  const telemetryContext = {
    ...(runId?.ok ? { runId: runId.value } : {}),
    ...(currentScore !== undefined ? { currentScore } : {}),
    ...(sessionToken?.ok ? { sessionToken: sessionToken.value } : {}),
  };

  const hasPending = value.pendingQuestion !== undefined;
  const hasAnswer = value.answer !== undefined;
  if (hasPending !== hasAnswer) {
    return failure(
      "INVALID_REQUEST",
      "pendingQuestion and answer must be provided together.",
    );
  }

  if (!hasPending) {
    if (history.length > 0) {
      return failure("INVALID_REQUEST", "An opening request must use an empty history.");
    }
    return success({ ...brief.value, history, ...telemetryContext });
  }

  if (history.length >= MAX_ROUNDS) {
    return failure("SESSION_COMPLETE", "This defense session already has six rounds.", {
      status: 409,
    });
  }

  const pendingQuestion = parsePanelQuestion(value.pendingQuestion, "pendingQuestion");
  if (!pendingQuestion.ok) return pendingQuestion;
  const answer = parseText(value.answer, "answer", INPUT_LIMITS.answer, { required: true });
  if (!answer.ok) return answer;

  return success({
    ...brief.value,
    history,
    ...telemetryContext,
    pendingQuestion: pendingQuestion.value,
    answer: answer.value,
  });
}

export function parseSessionVerificationRequest(
  value: unknown,
): ValidationResult<SessionVerificationRequest> {
  const brief = parseBrief(value);
  if (!brief.ok) return brief;
  if (!isRecord(value)) return failure("INVALID_REQUEST", "Request body must be an object.");

  if (!Array.isArray(value.history) || value.history.length > MAX_ROUNDS) {
    return failure("INVALID_REQUEST", `history must contain at most ${MAX_ROUNDS} rounds.`, {
      field: "history",
    });
  }
  const history: QA[] = [];
  for (let index = 0; index < value.history.length; index += 1) {
    const item = parseQA(value.history[index], index);
    if (!item.ok) return item;
    history.push(item.value);
  }

  if (!Number.isInteger(value.currentScore) || (value.currentScore as number) < 0 || (value.currentScore as number) > 100) {
    return failure("INVALID_REQUEST", "currentScore must be an integer from 0 to 100.", {
      field: "currentScore",
    });
  }
  if (typeof value.completed !== "boolean") {
    return failure("INVALID_REQUEST", "completed must be a boolean.", { field: "completed" });
  }

  const runId = value.runId === undefined ? undefined : parseAnonymousId(value.runId, "runId");
  if (runId && !runId.ok) return runId;
  const sessionToken =
    value.sessionToken === undefined
      ? undefined
      : parseSessionToken(value.sessionToken, "sessionToken");
  if (sessionToken && !sessionToken.ok) return sessionToken;
  const pendingQuestion =
    value.pendingQuestion === undefined
      ? undefined
      : parsePanelQuestion(value.pendingQuestion, "pendingQuestion");
  if (pendingQuestion && !pendingQuestion.ok) return pendingQuestion;

  if (value.completed && (history.length !== MAX_ROUNDS || pendingQuestion?.ok)) {
    return failure(
      "INVALID_REQUEST",
      `A completed session must contain ${MAX_ROUNDS} rounds and no pending question.`,
    );
  }
  if (!value.completed && (!pendingQuestion?.ok || history.length >= MAX_ROUNDS)) {
    return failure(
      "INVALID_REQUEST",
      "An active session must contain a pending question and fewer than six rounds.",
    );
  }

  return success({
    ...brief.value,
    currentScore: value.currentScore as number,
    history,
    completed: value.completed,
    ...(runId?.ok ? { runId: runId.value } : {}),
    ...(sessionToken?.ok ? { sessionToken: sessionToken.value } : {}),
    ...(pendingQuestion?.ok ? { pendingQuestion: pendingQuestion.value } : {}),
  });
}

export function parseSessionVerificationResponse(
  value: unknown,
): ValidationResult<SessionVerificationResponse> {
  if (!isRecord(value) || value.valid !== true) {
    return failure("INVALID_RESPONSE", "Session verification response is invalid.", { status: 502 });
  }
  const provenance = parseProvenance(value.provenance);
  return provenance.ok ? success({ valid: true, provenance: provenance.value }) : provenance;
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function parseProvenance(value: unknown): ValidationResult<Provenance> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Response provenance is missing.", { status: 502 });
  }
  if (value.generationMode !== "mock" && value.generationMode !== "live") {
    return failure("INVALID_RESPONSE", "Response generation mode is invalid.", { status: 502 });
  }
  if (value.evidenceMode !== "cached-demo" && value.evidenceMode !== "live-search") {
    return failure("INVALID_RESPONSE", "Response evidence mode is invalid.", { status: 502 });
  }
  if (typeof value.degraded !== "boolean") {
    return failure("INVALID_RESPONSE", "Response degraded state is invalid.", { status: 502 });
  }
  if (
    value.provider !== undefined &&
    value.provider !== "anthropic" &&
    value.provider !== "deepseek"
  ) {
    return failure("INVALID_RESPONSE", "Response AI provider is invalid.", { status: 502 });
  }
  const model =
    value.model === undefined
      ? undefined
      : parseText(value.model, "provenance.model", 120, { required: true });
  if (model && !model.ok) {
    return failure("INVALID_RESPONSE", "Response model is invalid.", { status: 502 });
  }
  return success({
    generationMode: value.generationMode,
    evidenceMode: value.evidenceMode,
    degraded: value.degraded,
    ...(value.provider ? { provider: value.provider } : {}),
    ...(model?.ok ? { model: model.value } : {}),
  });
}

function parseScorecard(value: unknown): ValidationResult<Scorecard> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Response scorecard is invalid.", { status: 502 });
  }
  const entries = [
    "pain",
    "differentiation",
    "feasibility",
    "substitutionResistance",
    "demoPotential",
  ] as const;
  const parsed: Partial<Scorecard> = {};
  for (const field of entries) {
    const score = parseScore(value[field], `scorecard.${field}`);
    if (!score.ok) {
      return failure("INVALID_RESPONSE", score.error.message, { status: 502, field });
    }
    parsed[field] = score.value;
  }
  return success(parsed as Scorecard);
}

function parseScoreRationales(value: unknown): ValidationResult<ScoreRationales> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Response score rationales are invalid.", { status: 502 });
  }
  const entries = [
    "pain",
    "differentiation",
    "feasibility",
    "substitutionResistance",
    "demoPotential",
  ] as const;
  const parsed: Partial<ScoreRationales> = {};
  for (const field of entries) {
    const rationale = parseText(
      value[field],
      `scoreRationales.${field}`,
      INPUT_LIMITS.scoreRationale,
      { required: true },
    );
    if (!rationale.ok) {
      return failure("INVALID_RESPONSE", rationale.error.message, { status: 502, field });
    }
    parsed[field] = rationale.value;
  }
  return success(parsed as ScoreRationales);
}

function parseEvidenceLevel(value: unknown, field: string): ValidationResult<EvidenceLevel> {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 4) {
    return failure("INVALID_RESPONSE", `${field} must be an integer from E0 to E4.`, {
      status: 502,
      field,
    });
  }
  return success(value as EvidenceLevel);
}

function parseVentureEvidenceProfile(value: unknown): ValidationResult<VentureEvidenceProfile> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Venture evidence profile is invalid.", { status: 502 });
  }
  const profile: Partial<VentureEvidenceProfile> = {};
  for (const domain of EVIDENCE_DOMAINS) {
    const level = parseEvidenceLevel(value[domain], `assessment.profile.${domain}`);
    if (!level.ok) return level;
    profile[domain] = level.value;
  }
  return success(profile as VentureEvidenceProfile);
}

function parseVentureRationales(value: unknown): ValidationResult<VentureEvidenceRationales> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Venture evidence rationales are invalid.", {
      status: 502,
    });
  }
  const rationales: Partial<VentureEvidenceRationales> = {};
  for (const domain of EVIDENCE_DOMAINS) {
    const rationale = parseText(
      value[domain],
      `assessment.rationales.${domain}`,
      INPUT_LIMITS.scoreRationale,
      { required: true },
    );
    if (!rationale.ok) {
      return failure("INVALID_RESPONSE", rationale.error.message, { status: 502, field: domain });
    }
    rationales[domain] = rationale.value;
  }
  return success(rationales as VentureEvidenceRationales);
}

function parseVentureAssessment(value: unknown): ValidationResult<VentureAssessment> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Venture assessment is invalid.", { status: 502 });
  }
  const rubricVersion = parseText(value.rubricVersion, "assessment.rubricVersion", 120, {
    required: true,
  });
  if (!rubricVersion.ok) {
    return failure("INVALID_RESPONSE", "Assessment rubric version is invalid.", { status: 502 });
  }
  if (rubricVersion.value !== RUBRIC_VERSION) {
    return failure("INVALID_RESPONSE", "Assessment rubric version is unsupported.", { status: 502 });
  }
  const stage = value.stage as VentureStage;
  if (stage !== "explore" && stage !== "validate" && stage !== "commit") {
    return failure("INVALID_RESPONSE", "Assessment stage is invalid.", { status: 502 });
  }
  const founderEvidenceLevel = parseEvidenceLevel(
    value.founderEvidenceLevel,
    "assessment.founderEvidenceLevel",
  );
  const evidenceCap = parseEvidenceLevel(value.evidenceCap, "assessment.evidenceCap");
  if (!founderEvidenceLevel.ok || !evidenceCap.ok) {
    return failure("INVALID_RESPONSE", "Assessment evidence level is invalid.", { status: 502 });
  }
  if (value.webEvidenceLevel !== 0 && value.webEvidenceLevel !== 1) {
    return failure("INVALID_RESPONSE", "Assessment web evidence level is invalid.", {
      status: 502,
    });
  }
  const webEvidenceLevel = value.webEvidenceLevel as 0 | 1;
  const direction = value.evidenceDirection as EvidenceDirection;
  if (
    direction !== "untested" &&
    direction !== "supports" &&
    direction !== "mixed" &&
    direction !== "contradicts"
  ) {
    return failure("INVALID_RESPONSE", "Assessment evidence direction is invalid.", {
      status: 502,
    });
  }
  if (
    !Number.isInteger(value.evidenceCount) ||
    (value.evidenceCount as number) < 0 ||
    (value.evidenceCount as number) > 10_000
  ) {
    return failure("INVALID_RESPONSE", "Assessment evidence count is invalid.", { status: 502 });
  }
  const profile = parseVentureEvidenceProfile(value.profile);
  if (!profile.ok) return profile;
  const rationales = parseVentureRationales(value.rationales);
  if (!rationales.ok) return rationales;
  const expectedEvidenceCap = Math.max(
    founderEvidenceLevel.value,
    webEvidenceLevel,
  ) as EvidenceLevel;
  if (evidenceCap.value !== expectedEvidenceCap) {
    return failure("INVALID_RESPONSE", "Assessment evidence ceiling is inconsistent.", {
      status: 502,
    });
  }
  const referenceCappedProfile = capEvidenceProfileByReferences({
    profile: profile.value,
    rationales: rationales.value,
    founderEvidenceLevel: founderEvidenceLevel.value,
    webEvidenceLevel,
  });
  const domainEvidenceCaps = evidenceCapsByDomain({
    rationales: rationales.value,
    founderEvidenceLevel: founderEvidenceLevel.value,
    webEvidenceLevel,
  });
  if (
    EVIDENCE_DOMAINS.some(
      (domain) => referenceCappedProfile[domain] !== profile.value[domain],
    )
  ) {
    return failure(
      "INVALID_RESPONSE",
      "Assessment profile exceeds the evidence cited for a domain.",
      { status: 502 },
    );
  }
  if (!Array.isArray(value.gateResults) || value.gateResults.length !== EVIDENCE_DOMAINS.length) {
    return failure("INVALID_RESPONSE", "Assessment gates are invalid.", { status: 502 });
  }
  const rawGateResults = value.gateResults as unknown[];
  const requirements = STAGE_REQUIREMENTS[stage];
  const gateResults = EVIDENCE_DOMAINS.map((domain, index) => {
    const gate = rawGateResults[index];
    if (!isRecord(gate) || gate.domain !== domain) return null;
    const requiredLevel = parseEvidenceLevel(gate.requiredLevel, `gateResults.${domain}.requiredLevel`);
    const observedLevel = parseEvidenceLevel(gate.observedLevel, `gateResults.${domain}.observedLevel`);
    if (!requiredLevel.ok || !observedLevel.ok || typeof gate.passed !== "boolean") return null;
    if (
      requiredLevel.value !== requirements[domain] ||
      observedLevel.value !== profile.value[domain] ||
      gate.passed !== (observedLevel.value >= requiredLevel.value)
    ) {
      return null;
    }
    return {
      domain,
      requiredLevel: requiredLevel.value,
      observedLevel: observedLevel.value,
      passed: gate.passed,
    };
  });
  if (gateResults.some((gate) => gate === null)) {
    return failure("INVALID_RESPONSE", "Assessment gate values are inconsistent.", { status: 502 });
  }
  const passedGates = (gateResults as VentureAssessment["gateResults"]).filter(
    (gate) => gate.passed,
  ).length;
  const readiness = Math.round((passedGates / EVIDENCE_DOMAINS.length) * 100);
  if (
    value.passedGates !== passedGates ||
    value.totalGates !== EVIDENCE_DOMAINS.length ||
    value.readiness !== readiness ||
    (value.robustness !== "stable" && value.robustness !== "sensitive")
  ) {
    return failure("INVALID_RESPONSE", "Assessment summary is inconsistent.", { status: 502 });
  }
  const derivedDecision = decisionFor(
    profile.value,
    stage,
    direction,
    domainEvidenceCaps,
  );
  if (
    value.robustness !==
    robustnessFor(derivedDecision, profile.value, stage, direction, domainEvidenceCaps)
  ) {
    return failure("INVALID_RESPONSE", "Assessment robustness is inconsistent.", { status: 502 });
  }
  return success({
    rubricVersion: rubricVersion.value,
    stage,
    founderEvidenceLevel: founderEvidenceLevel.value,
    webEvidenceLevel,
    evidenceCap: evidenceCap.value,
    evidenceDirection: direction,
    evidenceCount: value.evidenceCount as number,
    profile: profile.value,
    rationales: rationales.value,
    gateResults: gateResults as VentureAssessment["gateResults"],
    passedGates,
    totalGates: EVIDENCE_DOMAINS.length,
    readiness,
    robustness: value.robustness,
  });
}

function parseNextExperiment(value: unknown): ValidationResult<NextExperiment> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Next experiment is invalid.", { status: 502 });
  }
  const fields = [
    "hypothesis",
    "method",
    "metric",
    "passThreshold",
    "failThreshold",
    "timebox",
  ] as const;
  const parsed: Partial<NextExperiment> = {};
  for (const field of fields) {
    const item = parseText(value[field], `nextExperiment.${field}`, 480, { required: true });
    if (!item.ok) {
      return failure("INVALID_RESPONSE", item.error.message, { status: 502, field });
    }
    parsed[field] = item.value;
  }
  return success(parsed as NextExperiment);
}

function parseEvidence(value: unknown): ValidationResult<EvidenceItem[]> {
  if (!Array.isArray(value) || value.length > 8) {
    return failure("INVALID_RESPONSE", "Response evidence is invalid.", { status: 502 });
  }
  const evidence: EvidenceItem[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (!isRecord(item)) {
      return failure("INVALID_RESPONSE", `evidence[${index}] is invalid.`, { status: 502 });
    }
    const title = parseText(item.title, `evidence[${index}].title`, INPUT_LIMITS.evidenceTitle, {
      required: true,
    });
    const claim = parseText(item.claim, `evidence[${index}].claim`, INPUT_LIMITS.evidenceClaim, {
      required: true,
    });
    const url = parseText(item.url, `evidence[${index}].url`, 2048, { required: true });
    if (!title.ok || !claim.ok || !url.ok) {
      const error = !title.ok ? title.error : !claim.ok ? claim.error : !url.ok ? url.error : null;
      return failure("INVALID_RESPONSE", error?.message ?? "Evidence is invalid.", { status: 502 });
    }
    if (!isSafeHttpUrl(url.value)) {
      return failure("INVALID_RESPONSE", `evidence[${index}].url must use http or https.`, {
        status: 502,
      });
    }
    if (
      item.sourceType !== "competitor" &&
      item.sourceType !== "forum" &&
      item.sourceType !== "substitute" &&
      item.sourceType !== "pricing"
    ) {
      return failure("INVALID_RESPONSE", `evidence[${index}].sourceType is invalid.`, {
        status: 502,
      });
    }
    evidence.push({
      title: title.value,
      claim: claim.value,
      url: url.value,
      sourceType: item.sourceType,
    });
  }
  return success(evidence);
}

export function parseVerdictResult(value: unknown): ValidationResult<VerdictResult> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Verdict response must be an object.", { status: 502 });
  }
  if (
    value.verdict !== "BUILD" &&
    value.verdict !== "TEST" &&
    value.verdict !== "PIVOT" &&
    value.verdict !== "KILL"
  ) {
    return failure("INVALID_RESPONSE", "Verdict response has an invalid verdict.", { status: 502 });
  }
  const provenance = parseProvenance(value.provenance);
  if (!provenance.ok) return provenance;
  const brutalTruth = parseText(value.brutalTruth, "brutalTruth", 1600, { required: true });
  if (!brutalTruth.ok) return failure("INVALID_RESPONSE", brutalTruth.error.message, { status: 502 });
  const recommendedPivot = parseText(value.recommendedPivot, "recommendedPivot", 1600, {
    required: true,
  });
  if (!recommendedPivot.ok) {
    return failure("INVALID_RESPONSE", recommendedPivot.error.message, { status: 502 });
  }
  const scorecard = parseScorecard(value.scorecard);
  if (!scorecard.ok) return scorecard;
  const assessment =
    value.assessment === undefined ? undefined : parseVentureAssessment(value.assessment);
  if (assessment && !assessment.ok) return assessment;
  if (assessment?.ok) {
    const domainEvidenceCaps = evidenceCapsByDomain({
      rationales: assessment.value.rationales,
      founderEvidenceLevel: assessment.value.founderEvidenceLevel,
      webEvidenceLevel: assessment.value.webEvidenceLevel,
    });
    const derivedVerdict = decisionFor(
      assessment.value.profile,
      assessment.value.stage,
      assessment.value.evidenceDirection,
      domainEvidenceCaps,
    );
    if (value.verdict !== derivedVerdict) {
      return failure("INVALID_RESPONSE", "Verdict conflicts with the evidence gates.", {
        status: 502,
      });
    }
    const projectedScorecard = compatibilityScorecard(assessment.value.profile);
    if (
      (Object.keys(projectedScorecard) as Array<keyof Scorecard>).some(
        (field) => projectedScorecard[field] !== scorecard.value[field],
      )
    ) {
      return failure("INVALID_RESPONSE", "Compatibility scorecard is inconsistent.", {
        status: 502,
      });
    }
  }
  const scoreRationales =
    value.scoreRationales === undefined
      ? undefined
      : parseScoreRationales(value.scoreRationales);
  if (scoreRationales && !scoreRationales.ok) return scoreRationales;
  const evidence = parseEvidence(value.evidence);
  if (!evidence.ok) return evidence;
  const runId =
    value.runId === undefined ? undefined : parseAnonymousId(value.runId, "runId");
  if (runId && !runId.ok) {
    return failure("INVALID_RESPONSE", "Verdict run id is invalid.", { status: 502 });
  }
  const sessionToken =
    value.sessionToken === undefined
      ? undefined
      : parseSessionToken(value.sessionToken, "sessionToken");
  if (sessionToken && !sessionToken.ok) {
    return failure("INVALID_RESPONSE", "Verdict session token is invalid.", { status: 502 });
  }
  const nextExperiment =
    value.nextExperiment === undefined ? undefined : parseNextExperiment(value.nextExperiment);
  if (nextExperiment && !nextExperiment.ok) return nextExperiment;
  return success({
    ...(runId?.ok ? { runId: runId.value } : {}),
    ...(sessionToken?.ok ? { sessionToken: sessionToken.value } : {}),
    provenance: provenance.value,
    verdict: value.verdict,
    brutalTruth: brutalTruth.value,
    ...(assessment?.ok ? { assessment: assessment.value } : {}),
    recommendedPivot: recommendedPivot.value,
    scorecard: scorecard.value,
    ...(scoreRationales?.ok ? { scoreRationales: scoreRationales.value } : {}),
    evidence: evidence.value,
    ...(nextExperiment?.ok ? { nextExperiment: nextExperiment.value } : {}),
  });
}

export function parseCombatResponse(value: unknown): ValidationResult<CombatResponse> {
  if (!isRecord(value) || typeof value.done !== "boolean") {
    return failure("INVALID_RESPONSE", "Combat response is invalid.", { status: 502 });
  }
  const provenance = parseProvenance(value.provenance);
  if (!provenance.ok) return provenance;
  const next = value.next === undefined ? undefined : parsePanelQuestion(value.next, "next");
  if (next && !next.ok) return failure("INVALID_RESPONSE", next.error.message, { status: 502 });
  const sessionToken =
    value.sessionToken === undefined
      ? undefined
      : parseSessionToken(value.sessionToken, "sessionToken");
  if (sessionToken && !sessionToken.ok) {
    return failure("INVALID_RESPONSE", "Combat session token is invalid.", { status: 502 });
  }

  let graded: CombatResponse["graded"];
  if (value.graded !== undefined) {
    if (!isRecord(value.graded)) {
      return failure("INVALID_RESPONSE", "Combat grade is invalid.", { status: 502 });
    }
    const score = parseScore(value.graded.score, "graded.score");
    const critique = parseText(value.graded.critique, "graded.critique", INPUT_LIMITS.critique, {
      required: true,
    });
    if (!score.ok || !critique.ok || !Number.isInteger(value.graded.delta)) {
      return failure("INVALID_RESPONSE", "Combat grade is invalid.", { status: 502 });
    }
    graded = { score: score.value, critique: critique.value, delta: value.graded.delta as number };
  }

  return success({
    provenance: provenance.value,
    done: value.done,
    ...(sessionToken?.ok ? { sessionToken: sessionToken.value } : {}),
    ...(graded ? { graded } : {}),
    ...(next?.ok ? { next: next.value } : {}),
  });
}

export function parseSessionContextV1(value: unknown): ValidationResult<SessionContextV1> {
  if (!isRecord(value) || value.version !== 1) {
    return failure("INVALID_REQUEST", "Stored session has an unsupported version.");
  }
  const brief = parseBrief(value.brief);
  if (!brief.ok) return brief;
  const verdict = parseVerdictResult(value.verdict);
  if (!verdict.ok) return failure("INVALID_REQUEST", "Stored verdict is invalid.");
  const provenance = parseProvenance(value.provenance);
  if (!provenance.ok) return failure("INVALID_REQUEST", "Stored provenance is invalid.");
  return success({ version: 1, brief: brief.value, verdict: verdict.value, provenance: provenance.value });
}

export function parseLiveVerdictPayload(
  value: unknown,
  options: { availableWebEvidenceCount?: number } = {},
): ValidationResult<{
  brutalTruth: string;
  rawProfile: VentureEvidenceProfile;
  rationales: VentureEvidenceRationales;
  recommendedPivot: string;
  nextExperiment: NextExperiment;
}> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Live verdict payload is invalid.", { status: 502 });
  }
  const brutalTruth = parseText(value.brutal_truth, "brutal_truth", 1600, { required: true });
  if (!brutalTruth.ok) {
    return failure("INVALID_RESPONSE", brutalTruth.error.message, { status: 502 });
  }
  const recommendedPivot = parseText(value.recommended_next_test, "recommended_next_test", 1600, {
    required: true,
  });
  if (!recommendedPivot.ok) {
    return failure("INVALID_RESPONSE", recommendedPivot.error.message, { status: 502 });
  }
  if (!isRecord(value.evidence_profile) || !isRecord(value.evidence_reasons)) {
    return failure("INVALID_RESPONSE", "Live venture evidence profile is invalid.", { status: 502 });
  }
  const rawProfile: Partial<VentureEvidenceProfile> = {};
  const rationales: Partial<VentureEvidenceRationales> = {};
  const rawKeys: Record<EvidenceDomain, string> = {
    customerProblem: "customer_problem",
    valueBehavior: "value_behavior",
    feasibility: "feasibility",
    viability: "viability",
    advantage: "advantage",
  };
  const referencePrefix = /^\[((?:F1|W[1-8]|NONE)(?:\s*,\s*(?:F1|W[1-8]|NONE))*)\]/;
  const availableWebEvidenceCount = Math.max(
    0,
    Math.min(8, options.availableWebEvidenceCount ?? 8),
  );
  for (const domain of EVIDENCE_DOMAINS) {
    const rawKey = rawKeys[domain];
    const level = parseEvidenceLevel(value.evidence_profile[rawKey], `evidence_profile.${rawKey}`);
    if (!level.ok) return level;
    const rationale = parseText(
      value.evidence_reasons[rawKey],
      `evidence_reasons.${rawKey}`,
      INPUT_LIMITS.scoreRationale,
      { required: true },
    );
    const references = rationale.ok ? rationale.value.match(referencePrefix)?.[1] : undefined;
    if (!rationale.ok || !references) {
      return failure(
        "INVALID_RESPONSE",
        `${rawKey} rationale must begin with a valid evidence reference such as [F1], [W1], or [NONE].`,
        { status: 502, field: rawKey },
      );
    }
    const citedIds = references.split(",").map((reference) => reference.trim());
    if (
      (citedIds.includes("NONE") && citedIds.length > 1) ||
      citedIds.some((id) => {
        const webIndex = /^W([1-8])$/.exec(id)?.[1];
        return webIndex !== undefined && Number(webIndex) > availableWebEvidenceCount;
      })
    ) {
      return failure(
        "INVALID_RESPONSE",
        `${rawKey} rationale cites an unavailable or contradictory evidence reference.`,
        { status: 502, field: rawKey },
      );
    }
    rawProfile[domain] = level.value;
    rationales[domain] = rationale.value;
  }
  const next = isRecord(value.next_experiment)
    ? {
        hypothesis: value.next_experiment.hypothesis,
        method: value.next_experiment.method,
        metric: value.next_experiment.metric,
        passThreshold: value.next_experiment.pass_threshold,
        failThreshold: value.next_experiment.fail_threshold,
        timebox: value.next_experiment.timebox,
      }
    : null;
  const nextExperiment = parseNextExperiment(next);
  if (!nextExperiment.ok) return nextExperiment;
  return success({
    brutalTruth: brutalTruth.value,
    rawProfile: rawProfile as VentureEvidenceProfile,
    rationales: rationales as VentureEvidenceRationales,
    recommendedPivot: recommendedPivot.value,
    nextExperiment: nextExperiment.value,
  });
}

export function parseLiveOpeningPayload(value: unknown): ValidationResult<PanelQuestion> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Live opening payload is invalid.", { status: 502 });
  }
  const agent = parseAgent(value.agent, "agent");
  const question = parseText(value.question, "question", INPUT_LIMITS.question, {
    required: true,
  });
  if (!agent.ok || !question.ok) {
    return failure("INVALID_RESPONSE", "Live opening payload is invalid.", { status: 502 });
  }
  return success({ agent: agent.value, question: question.value });
}

// Combat requests may carry the verdict's evidence so live questioning stays
// grounded in it. Evidence is an enhancement: anything malformed is dropped
// rather than failing the request.
export function parseOptionalEvidence(value: unknown): EvidenceItem[] | undefined {
  if (value === undefined) return undefined;
  const parsed = parseEvidence(value);
  return parsed.ok && parsed.value.length > 0 ? parsed.value : undefined;
}

export function parseLiveGradePayload(value: unknown): ValidationResult<{
  score: number;
  critique: string;
  nextAgent: string;
  nextQuestion: string;
}> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Live grade payload is invalid.", { status: 502 });
  }
  const score = parseScore(value.score, "score");
  const critique = parseText(value.critique, "critique", INPUT_LIMITS.critique, { required: true });
  const nextAgent = parseAgent(value.next_agent, "next_agent");
  const nextQuestion = parseText(value.next_question, "next_question", INPUT_LIMITS.question, {
    required: true,
  });
  if (!score.ok || !critique.ok || !nextAgent.ok || !nextQuestion.ok) {
    return failure("INVALID_RESPONSE", "Live grade payload is invalid.", { status: 502 });
  }
  return success({
    score: score.value,
    critique: critique.value,
    nextAgent: nextAgent.value,
    nextQuestion: nextQuestion.value,
  });
}
