import { liveEnabled, liveVerdict } from "@/lib/ai";
import { styleForRun } from "@/lib/interrogation-style";
import { mockVerdict } from "@/lib/mock";
import { checkActorRateLimit, clientKey, rateLimitError } from "@/lib/rate-limit";
import { apiJson, guardApiRequest } from "@/lib/request-guard";
import { searchEnabled, searchEvidence } from "@/lib/search";
import { assertSessionSigningConfigured, issueSessionToken } from "@/lib/session-token";
import { extractSid, logEvent } from "@/lib/telemetry";
import { startingScoreFromScorecard, type EvidenceItem, type VerdictResult } from "@/lib/types";
import { parseVerdictRequest, readJsonBody } from "@/lib/validation";

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(request: Request) {
  const startedAt = Date.now();
  const rejected = guardApiRequest(request);
  if (rejected) return rejected;
  // Fail before search/model spend if a production-like deployment missed the
  // secret required to protect the defense state.
  try {
    assertSessionSigningConfigured();
  } catch {
    console.error("SESSION_SIGNING_SECRET is missing or too short; refusing to serve verdicts.");
    return apiJson(
      {
        code: "SERVER_MISCONFIGURED",
        message: "The server is not fully configured yet. Try again later.",
        retryable: true,
      },
      { status: 503 },
    );
  }

  const json = await readJsonBody(request);
  if (!json.ok) return apiJson(json.error, { status: json.status });

  const parsed = parseVerdictRequest(json.value);
  if (!parsed.ok) return apiJson(parsed.error, { status: parsed.status });

  const sid = extractSid(json.value);
  const limit = checkActorRateLimit(
    clientKey(request),
    sid,
    "verdict",
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_MS,
  );
  if (!limit.allowed) {
    return apiJson(rateLimitError(limit.retryAfterSeconds), {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }
  const runId = crypto.randomUUID();
  const { idea, targetUser } = parsed.value;

  let evidence: EvidenceItem[] | undefined;
  if (searchEnabled()) {
    try {
      evidence = await searchEvidence(idea, targetUser, request.signal);
    } catch (error) {
      console.error("Evidence search failed; using cached demo set.", error);
      logEvent("evidence_search_failed", {
        sid,
        runId,
        evidenceMode: "cached-demo",
        durationMs: Math.max(0, Date.now() - startedAt),
      });
    }
  }

  let result: VerdictResult;
  if (!liveEnabled()) {
    result = mockVerdict(idea, targetUser);
    if (evidence) {
      result = {
        ...result,
        evidence,
        provenance: { ...result.provenance, evidenceMode: "live-search" },
      };
    }
  } else {
    try {
      result = await liveVerdict(idea, targetUser, evidence, request.signal);
    } catch {
      console.error("Live verdict failed; serving deterministic fallback.");
      result = mockVerdict(idea, targetUser, { degraded: true });
    }
  }

  const combatEvidence =
    result.provenance.evidenceMode === "live-search" ? result.evidence : undefined;
  const response: VerdictResult = {
    ...result,
    runId,
    sessionToken: issueSessionToken({
      runId,
      brief: { idea, targetUser },
      evidence: combatEvidence,
      currentScore: startingScoreFromScorecard(result.scorecard),
      history: [],
      style: styleForRun(runId),
      completed: false,
      provenance: result.provenance,
    }),
  };
  logEvent("verdict_served", {
    sid,
    runId,
    verdict: result.verdict,
    provider: result.provenance.provider ?? "mock",
    model: result.provenance.model,
    degraded: result.provenance.degraded,
    evidenceMode: result.provenance.evidenceMode,
    durationMs: Math.max(0, Date.now() - startedAt),
    ideaLength: idea.length,
  });
  return apiJson(response);
}
