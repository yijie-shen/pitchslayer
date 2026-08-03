import { afterEach, describe, expect, it, vi } from "vitest";
import { recordSession } from "@/lib/history";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("local rehearsal history", () => {
  it("compares personal bests only within the same brief", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });

    expect(recordSession(62, "idea-a")).toMatchObject({ previous: null, runs: 1 });
    expect(recordSession(70, "idea-b")).toMatchObject({ previous: null, runs: 1 });
    expect(recordSession(66, "idea-a")).toMatchObject({ previous: 62, best: 66, runs: 2 });
  });

  it("does not count a restored report twice for the same run", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });

    expect(recordSession(62, "idea-a", "run-a")).toMatchObject({
      previous: null,
      runs: 1,
    });
    expect(recordSession(62, "idea-a", "run-a")).toMatchObject({
      previous: null,
      runs: 1,
    });
    expect(recordSession(70, "idea-a", "run-b")).toMatchObject({
      previous: 62,
      best: 70,
      isNewBest: true,
      runs: 2,
    });

    const stored = JSON.parse(values.get("ps_score_history") ?? "[]") as unknown[];
    expect(stored).toHaveLength(2);
  });
});
