import { afterEach, describe, expect, it, vi } from "vitest";
import { postFeedback } from "@/lib/api-client";

const PAYLOAD = {
  round: 2,
  score: 7,
  helpful: true,
  runId: "run-12345678",
  evidenceMode: "cached-demo" as const,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubWindow(): void {
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: () => "sid-12345678",
      setItem: vi.fn(),
    },
    setTimeout,
    clearTimeout,
  });
}

describe("critique feedback client", () => {
  it("returns false after a short timeout instead of hanging", async () => {
    stubWindow();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        });
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(postFeedback(PAYLOAD, { timeoutMs: 5 })).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("reports successful delivery", async () => {
    stubWindow();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));

    await expect(postFeedback(PAYLOAD, { timeoutMs: 50 })).resolves.toBe(true);
  });
});
