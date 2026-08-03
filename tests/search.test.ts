import { afterEach, describe, expect, it, vi } from "vitest";
import { searchEvidence } from "@/lib/search";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("live evidence search request contract", () => {
  it("propagates caller cancellation while keeping its own timeout", async () => {
    vi.stubEnv("TAVILY_API_KEY", "unit-test-key");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              title: "Competitor pricing overview",
              url: "https://one.example/pricing",
              content: "A sufficiently detailed competitor claim with a published monthly price.",
            },
            {
              title: "Customer alternatives report",
              url: "https://two.example/report",
              content: "A sufficiently detailed user-alternative claim from a separate source.",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    await searchEvidence("pitch rehearsal", "founders", controller.signal);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect((init.signal as AbortSignal).aborted).toBe(false);
    controller.abort();
    expect((init.signal as AbortSignal).aborted).toBe(true);
  });

  it("treats university guidance as a substitute instead of a forum or competitor", async () => {
    vi.stubEnv("TAVILY_API_KEY", "unit-test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            results: [
              {
                title: "Official travel guidance for international students",
                url: "https://isso.example.edu/student-travel",
                content:
                  "The university international office provides official travel guidance at no charge.",
              },
              {
                title: "Commercial visa planning product",
                url: "https://planner.example/product",
                content:
                  "A commercial product provides itinerary and visa planning for international students.",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const evidence = await searchEvidence("visa travel planner", "international students");
    expect(evidence?.[0].sourceType).toBe("substitute");
    expect(evidence?.[1].sourceType).toBe("competitor");
  });
});
