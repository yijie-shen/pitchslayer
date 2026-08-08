import { liveEnabled } from "@/lib/ai";
import { styleForRun } from "@/lib/interrogation-style";
import { DEMO_PROVENANCE } from "@/lib/mock";
import { checkActorRateLimit, clientKey, rateLimitError } from "@/lib/rate-limit";
import { extractSid } from "@/lib/telemetry";
import { normalizeBrief } from "@/lib/rubric";
import { apiJson, guardApiRequest } from "@/lib/request-guard";
import { inspectSessionToken, verifySessionToken } from "@/lib/session-token";
import {
  isRecord,
  parseOptionalEvidence,
  parseSessionVerificationRequest,
  readJsonBody,
} from "@/lib/validation";

const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

function invalidSessionResponse() {
  return apiJson(
    {
      code: "INVALID_SESSION",
      message: "This saved defense could not be verified. A new defense is required.",
      retryable: false,
    },
    { status: 401 },
  );
}

export async function POST(request: Request) {
  const rejected = guardApiRequest(request);
  if (rejected) return rejected;

  const json = await readJsonBody(request);
  if (!json.ok) return apiJson(json.error, { status: json.status });
  const parsed = parseSessionVerificationRequest(json.value);
  if (!parsed.ok) return invalidSessionResponse();

  const limit = checkActorRateLimit(
    clientKey(request),
    extractSid(json.value),
    "session-verify",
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
  const { runId, currentScore, history, pendingQuestion, sessionToken, completed } =
    parsed.value;
  const brief = normalizeBrief(parsed.value);
  const signedSessionRequired = process.env.NODE_ENV === "production" || liveEnabled();
  if (!sessionToken && !signedSessionRequired) {
    return apiJson({ valid: true as const, provenance: DEMO_PROVENANCE });
  }
  const claims = inspectSessionToken(sessionToken);
  const evidence = suppliedEvidence ?? (claims?.evidence.length ? claims.evidence : undefined);
  if (
    !runId ||
    !verifySessionToken(sessionToken, {
      runId,
      brief,
      evidence,
      currentScore,
      history,
      pending: pendingQuestion,
      style: styleForRun(runId),
      completed,
    })
  ) {
    return invalidSessionResponse();
  }

  if (!claims) return invalidSessionResponse();
  return apiJson({ valid: true as const, provenance: claims.provenance });
}
