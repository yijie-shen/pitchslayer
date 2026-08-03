import {
  AGENTS,
  MAX_ROUNDS,
  type ApiError,
  type BriefSnapshot,
  type CombatRequest,
  type CombatResponse,
  type EvidenceItem,
  type PanelQuestion,
  type Provenance,
  type QA,
  type Scorecard,
  type ScoreRationales,
  type SessionContextV1,
  type SessionVerificationRequest,
  type SessionVerificationResponse,
  type VerdictRequest,
  type VerdictResult,
} from "./types";

export const INPUT_LIMITS = {
  requestBytes: 64 * 1024,
  idea: 600,
  targetUser: 240,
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

  return success({ idea: idea.value, targetUser: targetUser.value });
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
  if (value.verdict !== "BUILD" && value.verdict !== "PIVOT" && value.verdict !== "KILL") {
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
  return success({
    ...(runId?.ok ? { runId: runId.value } : {}),
    ...(sessionToken?.ok ? { sessionToken: sessionToken.value } : {}),
    provenance: provenance.value,
    verdict: value.verdict,
    brutalTruth: brutalTruth.value,
    recommendedPivot: recommendedPivot.value,
    scorecard: scorecard.value,
    ...(scoreRationales?.ok ? { scoreRationales: scoreRationales.value } : {}),
    evidence: evidence.value,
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

export function parseLiveVerdictPayload(value: unknown): ValidationResult<{
  verdict: VerdictResult["verdict"];
  brutalTruth: string;
  scorecard: Scorecard;
  scoreRationales: ScoreRationales;
  recommendedPivot: string;
}> {
  if (!isRecord(value)) {
    return failure("INVALID_RESPONSE", "Live verdict payload is invalid.", { status: 502 });
  }
  const normalized = {
    verdict: value.verdict,
    brutalTruth: value.brutal_truth,
    scorecard: isRecord(value.scorecard)
      ? {
          pain: value.scorecard.pain,
          differentiation: value.scorecard.differentiation,
          feasibility: value.scorecard.feasibility,
          substitutionResistance: value.scorecard.substitution_resistance,
          demoPotential: value.scorecard.demo_potential,
        }
      : null,
    scoreRationales: isRecord(value.score_reasons)
      ? {
          pain: value.score_reasons.pain,
          differentiation: value.score_reasons.differentiation,
          feasibility: value.score_reasons.feasibility,
          substitutionResistance: value.score_reasons.substitution_resistance,
          demoPotential: value.score_reasons.demo_potential,
        }
      : null,
    evidence: [],
    recommendedPivot: value.recommended_pivot,
    provenance: { generationMode: "live", evidenceMode: "cached-demo", degraded: false },
  };
  const parsed = parseVerdictResult(normalized);
  if (!parsed.ok || !parsed.value.scoreRationales) {
    return failure("INVALID_RESPONSE", "Live verdict score rationales are invalid.", {
      status: 502,
    });
  }
  return success({
    verdict: parsed.value.verdict,
    brutalTruth: parsed.value.brutalTruth,
    scorecard: parsed.value.scorecard,
    scoreRationales: parsed.value.scoreRationales,
    recommendedPivot: parsed.value.recommendedPivot,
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
