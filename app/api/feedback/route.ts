import { checkRateLimit, clientKey, rateLimitError } from "@/lib/rate-limit";
import { apiJson, apiNoContent, guardApiRequest } from "@/lib/request-guard";
import { inspectSessionToken } from "@/lib/session-token";
import { extractRunId, extractSid, logEvent } from "@/lib/telemetry";
import { isRecord, readJsonBody } from "@/lib/validation";

const RATE_LIMIT_MAX = 40;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(request: Request) {
  const startedAt = Date.now();
  const rejected = guardApiRequest(request);
  if (rejected) return rejected;

  const limit = checkRateLimit(clientKey(request), "feedback", RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  if (!limit.allowed) {
    return apiJson(rateLimitError(limit.retryAfterSeconds), {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const json = await readJsonBody(request);
  if (!json.ok) return apiJson(json.error, { status: json.status });

  const body = json.value;
  if (!isRecord(body) || typeof body.helpful !== "boolean") {
    return apiJson(
      { code: "INVALID_REQUEST", message: "helpful must be a boolean.", retryable: false },
      { status: 400 },
    );
  }

  const round =
    Number.isInteger(body.round) && (body.round as number) >= 1 && (body.round as number) <= 8
      ? (body.round as number)
      : undefined;
  const score =
    Number.isInteger(body.score) && (body.score as number) >= 0 && (body.score as number) <= 10
      ? (body.score as number)
      : undefined;
  const sessionToken = typeof body.sessionToken === "string" ? body.sessionToken : undefined;
  const claims = inspectSessionToken(sessionToken);
  const runId = extractRunId(body);
  const signedSessionRequired = process.env.NODE_ENV === "production";
  if (
    (sessionToken || signedSessionRequired) &&
    (!claims ||
      !runId ||
      claims.runId !== runId ||
      claims.round !== round ||
      claims.lastGradeScore !== score)
  ) {
    return apiJson(
      {
        code: "INVALID_SESSION",
        message: "This feedback does not match an active defense round.",
        retryable: false,
      },
      { status: 401 },
    );
  }

  logEvent("critique_feedback", {
    sid: extractSid(body),
    runId,
    helpful: body.helpful,
    round,
    score,
    rubricVersion: claims?.rubricVersion,
    scoreModel: claims?.scoreModel,
    evidenceMode:
      claims?.evidenceMode ??
      (body.evidenceMode === "live-search" ? "live-search" : "cached-demo"),
    durationMs: Math.max(0, Date.now() - startedAt),
  });

  return apiNoContent();
}
