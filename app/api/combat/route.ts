import {
  liveEnabled,
  liveGradeAndFollowUp,
  liveModel,
  liveOpeningQuestion,
  liveProvider,
} from "@/lib/ai";
import { styleForRun } from "@/lib/interrogation-style";
import { DEMO_PROVENANCE, mockGrade, mockNextQuestion } from "@/lib/mock";
import { checkActorRateLimit, clientKey, rateLimitError } from "@/lib/rate-limit";
import { normalizeBrief } from "@/lib/rubric";
import { apiJson, guardApiRequest } from "@/lib/request-guard";
import {
  carrySessionDegradation,
  inspectSessionToken,
  issueSessionToken,
  sessionTokenFailureReason,
} from "@/lib/session-token";
import { extractSid, logEvent } from "@/lib/telemetry";
import { detectAppLocale } from "@/lib/locale";
import {
  type CombatResponse,
  MAX_ROUNDS,
  RUBRIC_VERSION,
  SCORE_MODEL,
  deltaAfterRound,
  scoreAfterRound,
  scoreBeforeRound,
} from "@/lib/types";
import {
  isRecord,
  parseCombatRequest,
  parseOptionalEvidence,
  readJsonBody,
} from "@/lib/validation";

const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

function invalidSessionResponse() {
  return apiJson(
    {
      code: "INVALID_SESSION",
      message: "This defense session is missing or no longer valid. Run a new verdict.",
      retryable: false,
    },
    { status: 401 },
  );
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const rejected = guardApiRequest(request);
  if (rejected) return rejected;

  const json = await readJsonBody(request);
  if (!json.ok) return apiJson(json.error, { status: json.status });

  const parsed = parseCombatRequest(json.value);
  if (!parsed.ok) return apiJson(parsed.error, { status: parsed.status });

  const sid = extractSid(json.value);
  const limit = checkActorRateLimit(
    clientKey(request),
    sid,
    "combat",
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_MS,
  );
  if (!limit.allowed) {
    return apiJson(rateLimitError(limit.retryAfterSeconds), {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }
  const suppliedEvidence = parseOptionalEvidence(
    isRecord(json.value) ? json.value.evidence : undefined,
  );
  const {
    idea,
    targetUser,
    history,
    pendingQuestion,
    answer,
    runId,
    currentScore,
    sessionToken,
  } = parsed.value;
  const brief = normalizeBrief(parsed.value);
  const locale = detectAppLocale(idea, targetUser, answer);
  const style = styleForRun(runId ?? sid ?? "legacy-session");
  const signedSessionRequired = process.env.NODE_ENV === "production" || liveEnabled();
  const signedState = inspectSessionToken(sessionToken);
  const sessionRubricVersion = signedState?.rubricVersion ?? RUBRIC_VERSION;
  const sessionScoreModel = signedState?.scoreModel ?? SCORE_MODEL;
  // New signed sessions carry their trusted evidence inside the token. A
  // supplied evidence object is only used to verify older clients and is
  // never allowed to replace the signed evidence used by the panel.
  const evidence = signedState?.evidence.length ? signedState.evidence : suppliedEvidence;
  const verificationEvidence = suppliedEvidence ?? evidence;
  if (sessionToken || signedSessionRequired) {
    const failureReason =
      !runId || currentScore === undefined
        ? "missing-binding"
        : sessionTokenFailureReason(sessionToken, {
        runId,
        brief,
        evidence: verificationEvidence,
        currentScore,
        history,
        pending: pendingQuestion,
        style,
        completed: false,
      });
    if (failureReason) {
      console.warn("[session_token_rejected]", {
        reason: failureReason,
        hasEvidence: Boolean(evidence),
        historyLength: history.length,
        hasPendingQuestion: Boolean(pendingQuestion),
      });
      return invalidSessionResponse();
    }
  }

  if (!pendingQuestion || answer === undefined) {
    const liveOpeningConfigured = liveEnabled();
    if (liveOpeningConfigured) {
      try {
        const next = await liveOpeningQuestion(idea, targetUser, evidence, request.signal);
        const openingProvenance = carrySessionDegradation({
          generationMode: "live" as const,
          evidenceMode: evidence ? ("live-search" as const) : ("cached-demo" as const),
          degraded: false,
          provider: liveProvider(),
          model: liveModel(),
        }, sessionToken);
        const opening: CombatResponse = {
          provenance: openingProvenance,
          next,
          done: false,
          ...(runId && currentScore !== undefined
            ? {
                sessionToken: issueSessionToken({
                  runId,
                  brief,
                  evidence,
                  currentScore,
                  history,
                  pending: next,
                  style,
                  completed: false,
                  provenance: openingProvenance,
                  rubricVersion: sessionRubricVersion,
                  scoreModel: sessionScoreModel,
                }),
              }
            : {}),
        };
        logEvent("combat_opened", {
          sid,
          runId,
          ideaLength: idea.length,
          provider: liveProvider(),
          model: liveModel(),
          degraded: opening.provenance.degraded,
          evidenceMode: opening.provenance.evidenceMode,
          durationMs: Math.max(0, Date.now() - startedAt),
          style,
          rubricVersion: sessionRubricVersion,
          scoreModel: sessionScoreModel,
        });
        return apiJson(opening);
      } catch {
        console.error("Live opening question failed; serving deterministic opening.");
      }
    }

    const next = mockNextQuestion(0, locale);
    const openingProvenance = carrySessionDegradation(
      { ...DEMO_PROVENANCE, degraded: liveOpeningConfigured },
      sessionToken,
    );
    const opening: CombatResponse = {
      provenance: openingProvenance,
      next,
      done: false,
      ...(runId && currentScore !== undefined
        ? {
            sessionToken: issueSessionToken({
              runId,
              brief,
              evidence,
              currentScore,
              history,
              pending: next,
              style,
              completed: false,
              provenance: openingProvenance,
              rubricVersion: sessionRubricVersion,
              scoreModel: sessionScoreModel,
            }),
          }
        : {}),
    };
    logEvent("combat_opened", {
      sid,
      runId,
      ideaLength: idea.length,
      provider: "mock",
      degraded: opening.provenance.degraded,
      evidenceMode: opening.provenance.evidenceMode,
      durationMs: Math.max(0, Date.now() - startedAt),
      style,
      rubricVersion: sessionRubricVersion,
      scoreModel: sessionScoreModel,
    });
    return apiJson(opening);
  }

  const roundsAfter = history.length + 1;
  const done = roundsAfter >= MAX_ROUNDS;

  if (liveEnabled()) {
    try {
      const grade = await liveGradeAndFollowUp(
        idea,
        targetUser,
        history,
        pendingQuestion,
        answer,
        done,
        evidence,
        style,
        request.signal,
      );
      const graded = {
        score: grade.score,
        critique: grade.critique,
        delta: deltaAfterRound(currentScore, history, grade.score),
      };
      const next = done ? undefined : { agent: grade.nextAgent, question: grade.nextQuestion };
      const scoreBefore = scoreBeforeRound(currentScore, history);
      const scoreAfter = scoreAfterRound(currentScore, history, grade.score);
      const historyAfter = [
        ...history,
        {
          agent: pendingQuestion.agent,
          question: pendingQuestion.question,
          answer,
          score: graded.score,
          critique: graded.critique,
        },
      ];
      const liveProvenance = carrySessionDegradation({
        generationMode: "live" as const,
        evidenceMode: evidence ? ("live-search" as const) : ("cached-demo" as const),
        degraded: false,
        provider: liveProvider(),
        model: liveModel(),
      }, sessionToken);
      const live: CombatResponse = {
        provenance: liveProvenance,
        graded,
        next,
        done,
        ...(runId && currentScore !== undefined
          ? {
              sessionToken: issueSessionToken({
                runId,
                brief,
                evidence,
                currentScore: scoreAfter,
                history: historyAfter,
                pending: next,
                style,
                completed: done,
                provenance: liveProvenance,
                rubricVersion: sessionRubricVersion,
                scoreModel: sessionScoreModel,
              }),
            }
          : {}),
      };
      logEvent(done ? "combat_completed" : "answer_graded", {
        sid,
        runId,
        round: roundsAfter,
        score: grade.score,
        delta: graded.delta,
        scoreBefore,
        scoreAfter,
        scoreModel: sessionScoreModel,
        rubricVersion: sessionRubricVersion,
        ...(done
          ? {
              finalScore: scoreAfter,
            }
          : {}),
        provider: liveProvider(),
        model: liveModel(),
        degraded: live.provenance.degraded,
        evidenceMode: live.provenance.evidenceMode,
        durationMs: Math.max(0, Date.now() - startedAt),
        style,
        answerLength: answer.length,
      });
      return apiJson(live);
    } catch {
      console.error("Live combat grading failed; serving deterministic fallback.");
    }
  }

  // When live grading is configured but failed mid-session, the heuristic score
  // must not move a live survival score: serve the critique for continuity but
  // zero the delta and label it so the founder knows this round wasn't counted.
  const degraded = liveEnabled();
  const mock = mockGrade(answer, history, locale);
  const chinese = locale === "zh-CN";
  const scoreBefore = scoreBeforeRound(currentScore, history);
  const weightedDelta = deltaAfterRound(currentScore, history, mock.score);
  const graded = degraded
    ? {
        ...mock,
        delta: 0,
        critique: `${chinese ? "[备用评分——本轮未计入总分]" : "[Fallback grading — this round is not counted]"} ${mock.critique}`,
      }
    : { ...mock, delta: weightedDelta };

  const next = done ? undefined : mockNextQuestion(roundsAfter, locale);
  const scoreAfter = degraded
    ? scoreBefore
    : scoreAfterRound(currentScore, history, graded.score);
  const historyAfter = [
    ...history,
    {
      agent: pendingQuestion.agent,
      question: pendingQuestion.question,
      answer,
      score: graded.score,
      critique: graded.critique,
    },
  ];
  const fallbackProvenance = carrySessionDegradation(
    { ...DEMO_PROVENANCE, degraded },
    sessionToken,
  );
  const fallback: CombatResponse = {
    provenance: fallbackProvenance,
    graded,
    next,
    done,
    ...(runId && currentScore !== undefined
      ? {
          sessionToken: issueSessionToken({
            runId,
            brief,
            evidence,
            currentScore: scoreAfter,
            history: historyAfter,
            pending: next,
            style,
            completed: done,
            provenance: fallbackProvenance,
            rubricVersion: sessionRubricVersion,
            scoreModel: sessionScoreModel,
          }),
        }
      : {}),
  };
  logEvent(done ? "combat_completed" : "answer_graded", {
    sid,
    runId,
    round: roundsAfter,
    score: graded.score,
    delta: graded.delta,
    scoreBefore,
    scoreAfter,
    scoreModel: sessionScoreModel,
    rubricVersion: sessionRubricVersion,
    ...(done
      ? {
          finalScore: scoreAfter,
        }
      : {}),
    provider: "mock",
    degraded,
    evidenceMode: fallback.provenance.evidenceMode,
    durationMs: Math.max(0, Date.now() - startedAt),
    style,
    answerLength: answer.length,
  });
  return apiJson(fallback);
}
