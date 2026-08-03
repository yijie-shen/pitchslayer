import type {
  ApiError,
  CombatRequest,
  CombatResponse,
  EvidenceMode,
  SessionVerificationRequest,
  SessionVerificationResponse,
  VerdictRequest,
  VerdictResult,
} from "./types";
import {
  isRecord,
  parseCombatResponse,
  parseSessionVerificationResponse,
  parseVerdictResult,
  type ValidationResult,
} from "./validation";

const DEFAULT_TIMEOUT_MS = 12_000;
const SID_KEY = "ps_sid";

// Anonymous per-browser session id so server telemetry can group a user's
// verdict and combat rounds without collecting any identity.
function sessionSid(): string | undefined {
  try {
    let sid = window.sessionStorage.getItem(SID_KEY);
    if (!sid) {
      sid = crypto.randomUUID();
      window.sessionStorage.setItem(SID_KEY, sid);
    }
    return sid;
  } catch {
    return undefined;
  }
}

export class ApiClientError extends Error {
  readonly detail: ApiError;
  readonly status: number;

  constructor(detail: ApiError, status = 0) {
    super(detail.message);
    this.name = "ApiClientError";
    this.detail = detail;
    this.status = status;
  }
}

type Parser<T> = (value: unknown) => ValidationResult<T>;

function parseApiError(value: unknown, status: number): ApiError {
  if (
    isRecord(value) &&
    typeof value.code === "string" &&
    typeof value.message === "string" &&
    typeof value.retryable === "boolean"
  ) {
    return {
      code: value.code as ApiError["code"],
      message: value.message,
      retryable: value.retryable,
      ...(typeof value.field === "string" ? { field: value.field } : {}),
    };
  }

  return {
    code: "INVALID_RESPONSE",
    message: status >= 500 ? "The service is temporarily unavailable." : "The request was rejected.",
    retryable: status >= 500,
  };
}

async function postJson<T>(
  path: string,
  body: unknown,
  parser: Parser<T>,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();
  options.signal?.addEventListener("abort", forwardAbort, { once: true });

  try {
    const sid = sessionSid();
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sid && isRecord(body) ? { ...body, sid } : body),
      signal: controller.signal,
    });

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ApiClientError(
        {
          code: "INVALID_RESPONSE",
          message: "The service returned an unreadable response.",
          retryable: true,
        },
        response.status,
      );
    }

    if (!response.ok) {
      throw new ApiClientError(parseApiError(payload, response.status), response.status);
    }

    const parsed = parser(payload);
    if (!parsed.ok) {
      throw new ApiClientError(parsed.error, parsed.status);
    }
    return parsed.value as T;
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    if (timedOut) {
      throw new ApiClientError({
        code: "TIMEOUT",
        message: "The request timed out. Your work is still here.",
        retryable: true,
      });
    }
    if (options.signal?.aborted) {
      throw error;
    }
    throw new ApiClientError({
      code: "NETWORK_ERROR",
      message: "The network request failed. Check your connection and try again.",
      retryable: true,
    });
  } finally {
    window.clearTimeout(timeout);
    options.signal?.removeEventListener("abort", forwardAbort);
  }
}

// Live search (up to ~9s) plus live model inference can exceed the old 12s
// default at p95; timing out client-side wastes the spend and drops the grade.
const VERDICT_TIMEOUT_MS = 35_000;
const COMBAT_TIMEOUT_MS = 30_000;

export function postVerdict(
  request: VerdictRequest,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<VerdictResult> {
  return postJson<VerdictResult>("/api/verdict", request, parseVerdictResult, {
    timeoutMs: VERDICT_TIMEOUT_MS,
    ...options,
  });
}

export function postCombat(
  request: CombatRequest,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<CombatResponse> {
  return postJson<CombatResponse>("/api/combat", request, parseCombatResponse, {
    timeoutMs: COMBAT_TIMEOUT_MS,
    ...options,
  });
}

export function postSessionVerification(
  request: SessionVerificationRequest,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<SessionVerificationResponse> {
  return postJson<SessionVerificationResponse>(
    "/api/session",
    request,
    parseSessionVerificationResponse,
    { timeoutMs: 8_000, ...options },
  );
}

const FEEDBACK_TIMEOUT_MS = 6_000;

// Critique feedback never interrupts the session flow, but it still resolves
// promptly so the rating controls cannot remain disabled on a stalled network.
export async function postFeedback(payload: {
  round: number;
  score: number;
  helpful: boolean;
  runId?: string;
  sessionToken?: string;
  evidenceMode: EvidenceMode;
}, options: { timeoutMs?: number } = {}): Promise<boolean> {
  const sid = sessionSid();
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? FEEDBACK_TIMEOUT_MS,
  );
  try {
    const response = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sid ? { ...payload, sid } : payload),
      keepalive: true,
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeout);
  }
}
