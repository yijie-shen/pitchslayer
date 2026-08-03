// Best-effort in-memory rate limiting for serverless API routes.
// Each warm instance keeps its own counters, which is enough to stop
// casual scripting and runaway loops from burning the live AI budget.
// Limits are set well above any legitimate single-user pace.

import { isIP } from "node:net";
import type { ApiError } from "./types";

interface WindowState {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, WindowState>();
const MAX_BUCKETS = 5_000;

function pruneForInsert(now: number): void {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, state] of buckets) {
    if (state.resetAt <= now) buckets.delete(key);
  }
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",", 1)[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (forwarded && isIP(forwarded)) return forwarded;
  if (realIp && isIP(realIp)) return realIp;
  return "unknown";
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

// Test suites burst far faster than any human; RATE_LIMIT_MULTIPLIER lets the
// e2e server raise the ceiling without touching the production defaults.
const LIMIT_MULTIPLIER = Math.max(1, Number(process.env.RATE_LIMIT_MULTIPLIER) || 1);

export function checkRateLimit(
  key: string,
  route: string,
  maxPerWindow: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  maxPerWindow *= LIMIT_MULTIPLIER;

  const bucketKey = `${route}:${key}`;
  const state = buckets.get(bucketKey);

  if (!state || state.resetAt <= now) {
    if (state) buckets.delete(bucketKey);
    pruneForInsert(now);
    buckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  state.count += 1;
  if (state.count > maxPerWindow) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((state.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

// Classrooms and carrier-grade NAT put many humans behind one IP, so a pure
// per-IP window starves exactly the audiences we most want to serve. Budget
// per anonymous browser (sid) instead, with a coarse per-IP ceiling so
// rotating sids cannot turn one address into an unlimited spigot.
export function checkActorRateLimit(
  ip: string,
  sid: string | undefined,
  route: string,
  actorMax: number,
  windowMs: number,
): RateLimitResult {
  const ipCeiling = checkRateLimit(ip, `${route}:ip`, actorMax * 6, windowMs);
  if (!ipCeiling.allowed) return ipCeiling;
  const actorKey = sid ? `sid:${sid}` : `ip:${ip}`;
  return checkRateLimit(actorKey, `${route}:actor`, actorMax, windowMs);
}

export function rateLimitError(retryAfterSeconds: number): ApiError {
  return {
    code: "RATE_LIMITED",
    message: `Too many requests. Try again in ${retryAfterSeconds}s.`,
    retryable: true,
  };
}
