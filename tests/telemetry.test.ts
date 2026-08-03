import { afterEach, describe, expect, it, vi } from "vitest";
import { RUBRIC_VERSION } from "@/lib/types";

const { afterTasks } = vi.hoisted(() => ({
  afterTasks: [] as Array<() => unknown | Promise<unknown>>,
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after(task: Promise<unknown> | (() => unknown | Promise<unknown>)) {
      afterTasks.push(typeof task === "function" ? task : () => task);
    },
  };
});

afterEach(() => {
  afterTasks.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("telemetry records", () => {
  it("uses a stable event id for the same logical transition", async () => {
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logEvent } = await import("@/lib/telemetry");
    const payload = {
      runId: "9d80ec19-2c78-4d78-904f-7f260cfca1df",
      round: 2,
      evidenceMode: "cached-demo" as const,
      durationMs: 20,
      score: 8,
    };

    logEvent("answer_graded", payload);
    logEvent("answer_graded", { ...payload, durationMs: 35 });

    const records = consoleSpy.mock.calls.map(([line]) =>
      JSON.parse(String(line).replace(/^\[telemetry\] /, "")),
    );
    expect(records[0].eventId).toBe("combat-9d80ec19-2c78-4d78-904f-7f260cfca1df-2");
    expect(records[1].eventId).toBe(records[0].eventId);
  });

  it("adds schema and build metadata without logging submitted text", async () => {
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abcdef1234567890");
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logEvent } = await import("@/lib/telemetry");

    logEvent("verdict_served", {
      sid: "anonymous-session",
      runId: "9d80ec19-2c78-4d78-904f-7f260cfca1df",
      evidenceMode: "live-search",
      durationMs: 321,
      verdict: "BUILD",
      ideaLength: 42,
    });

    expect(consoleSpy).toHaveBeenCalledOnce();
    const line = String(consoleSpy.mock.calls[0][0]);
    const record = JSON.parse(line.replace(/^\[telemetry\] /, ""));
    expect(record).toMatchObject({
      schemaVersion: 3,
      rubricVersion: RUBRIC_VERSION,
      buildId: "abcdef123456",
      event: "verdict_served",
      runId: "9d80ec19-2c78-4d78-904f-7f260cfca1df",
      evidenceMode: "live-search",
      durationMs: 321,
      ideaLength: 42,
    });
    expect(record.eventId).toMatch(/^[\w-]{8,64}$/);
    expect(record).not.toHaveProperty("idea");
    expect(record).not.toHaveProperty("answer");
  });

  it("uses the unique Vercel deployment URL when a git SHA is unavailable", async () => {
    vi.stubEnv("EVENTS_WEBHOOK_URL", "");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "");
    vi.stubEnv("VERCEL_DEPLOYMENT_ID", "");
    vi.stubEnv("VERCEL_URL", "pitchslayer-3mcwcky2g-1-j.vercel.app");
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logEvent } = await import("@/lib/telemetry");

    logEvent("verdict_served", {
      evidenceMode: "live-search",
      durationMs: 10,
    });

    const line = String(consoleSpy.mock.calls[0][0]);
    const record = JSON.parse(line.replace(/^\[telemetry\] /, ""));
    expect(record.buildId).toBe("pitchslayer-3mcwcky2g-1-j");
  });

  it("records a failed webhook delivery without surfacing the failure or exposing its URL", async () => {
    vi.stubEnv("EVENTS_WEBHOOK_URL", "https://example.test/pitchslayer-events");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logEvent } = await import("@/lib/telemetry");

    expect(() =>
      logEvent("combat_opened", {
        evidenceMode: "cached-demo",
        durationMs: 12,
      }),
    ).not.toThrow();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(afterTasks).toHaveLength(1);
    await expect(afterTasks[0]()).resolves.toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://example.test/pitchslayer-events",
      expect.objectContaining({ method: "POST" }),
    );
    const webhookBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(webhookBody.eventId).toMatch(/^[\w-]{8,64}$/);
    const deliveryLine = consoleSpy.mock.calls
      .map(([line]) => String(line))
      .find((line) => line.startsWith("[telemetry_delivery] "));
    expect(deliveryLine).toBeTruthy();
    expect(JSON.parse(String(deliveryLine).replace(/^\[telemetry_delivery\] /, ""))).toMatchObject({
      eventId: webhookBody.eventId,
      status: "failed",
    });
    expect(deliveryLine).not.toContain("example.test");
  });

  it("records successful webhook delivery status and HTTP metadata", async () => {
    vi.stubEnv("EVENTS_WEBHOOK_URL", "https://example.test/pitchslayer-events");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("ok", { status: 200 }));
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { logEvent } = await import("@/lib/telemetry");

    logEvent("combat_completed", {
      evidenceMode: "live-search",
      durationMs: 100,
      finalScore: 82,
    });
    await expect(afterTasks[0]()).resolves.toBeUndefined();

    const webhookBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    const deliveryLine = consoleSpy.mock.calls
      .map(([line]) => String(line))
      .find((line) => line.startsWith("[telemetry_delivery] "));
    expect(JSON.parse(String(deliveryLine).replace(/^\[telemetry_delivery\] /, ""))).toMatchObject({
      eventId: webhookBody.eventId,
      status: "delivered",
      httpStatus: 200,
    });
  });
});
