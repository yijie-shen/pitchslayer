// Fire-and-forget session telemetry.
// Always logs a structured line to the server console (visible in Vercel
// function logs). If EVENTS_WEBHOOK_URL is set, also POSTs the event there
// (Google Apps Script, n8n, Zapier - anything that accepts JSON).
// Telemetry must never block or fail a user request.

import { after } from "next/server";
import { RUBRIC_VERSION, type EvidenceMode } from "./types";

export type TelemetryEvent =
  | "verdict_served"
  | "combat_opened"
  | "answer_graded"
  | "combat_completed"
  | "critique_feedback"
  | "evidence_search_failed";

export interface TelemetryPayload {
  sid?: string;
  runId?: string;
  provider?: string;
  model?: string;
  rubricVersion?: string;
  degraded?: boolean;
  evidenceMode: EvidenceMode;
  durationMs: number;
  verdict?: string;
  ventureStage?: string;
  evidenceCap?: number;
  founderEvidenceLevel?: number;
  webEvidenceLevel?: number;
  passedGates?: number;
  readiness?: number;
  robustness?: string;
  round?: number;
  score?: number;
  delta?: number;
  scoreBefore?: number;
  scoreAfter?: number;
  scoreModel?: string;
  finalScore?: number;
  ideaLength?: number;
  answerLength?: number;
  helpful?: boolean;
  style?: string;
}

const WEBHOOK_URL = process.env.EVENTS_WEBHOOK_URL;
const WEBHOOK_TIMEOUT_MS = Number(process.env.EVENTS_WEBHOOK_TIMEOUT_MS || 4_000);
const SCHEMA_VERSION = 4;

function resolveBuildId(): string {
  const gitSha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (gitSha) return gitSha.slice(0, 12);

  const deploymentId = process.env.VERCEL_DEPLOYMENT_ID?.trim();
  if (deploymentId) return deploymentId.slice(0, 128);

  const deploymentUrl = process.env.VERCEL_URL?.trim()
    .replace(/^https?:\/\//, "")
    .replace(/\.vercel\.app$/, "");
  return deploymentUrl?.slice(0, 128) || "local";
}

const BUILD_ID = resolveBuildId();

function eventIdFor(event: TelemetryEvent, payload: TelemetryPayload): string {
  if (!payload.runId) return crypto.randomUUID();
  if (event === "verdict_served") return `verdict-${payload.runId}`;
  if (event === "combat_opened") return `combat-${payload.runId}-0`;
  if (event === "answer_graded" || event === "combat_completed") {
    return `combat-${payload.runId}-${payload.round ?? "unknown"}`;
  }
  if (event === "critique_feedback") {
    return `feedback-${payload.runId}-${payload.round ?? "unknown"}`;
  }
  return crypto.randomUUID();
}

export function extractSid(body: unknown): string | undefined {
  return extractAnonymousId(body, "sid");
}

export function extractRunId(body: unknown): string | undefined {
  return extractAnonymousId(body, "runId");
}

function extractAnonymousId(body: unknown, field: "sid" | "runId"): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[field];
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().slice(0, 64);
  return /^[\w-]{8,64}$/.test(normalized) ? normalized : undefined;
}

export function logEvent(event: TelemetryEvent, payload: TelemetryPayload): void {
  const { rubricVersion = RUBRIC_VERSION, ...eventPayload } = payload;
  const record = {
    // Stable per logical transition so webhook consumers can safely dedupe a
    // browser retry or a replayed request.
    eventId: eventIdFor(event, payload),
    ts: new Date().toISOString(),
    event,
    ...eventPayload,
    schemaVersion: SCHEMA_VERSION,
    rubricVersion,
    buildId: BUILD_ID,
  };

  console.log(`[telemetry] ${JSON.stringify(record)}`);

  if (!WEBHOOK_URL) return;
  try {
    after(() => deliverWebhook(WEBHOOK_URL, record));
  } catch {
    // Telemetry must never make the user request fail, even if the host cannot
    // register post-response work in the current execution context.
    logDelivery(record.eventId, "failed", { failureKind: "registration" });
  }
}

interface DeliveryMetadata {
  httpStatus?: number;
  failureKind?: "http" | "network" | "timeout" | "registration";
}

function logDelivery(
  eventId: string,
  status: "delivered" | "failed",
  metadata: DeliveryMetadata = {},
): void {
  console.log(
    `[telemetry_delivery] ${JSON.stringify({
      ts: new Date().toISOString(),
      eventId,
      status,
      ...metadata,
    })}`,
  );
}

async function deliverWebhook(url: string, record: { eventId: string }): Promise<void> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record),
      cache: "no-store",
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    if (!response.ok) {
      logDelivery(record.eventId, "failed", {
        failureKind: "http",
        httpStatus: response.status,
      });
      return;
    }
    logDelivery(record.eventId, "delivered", { httpStatus: response.status });
  } catch (error) {
    const failureKind =
      error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "network";
    logDelivery(record.eventId, "failed", { failureKind });
  }
}
