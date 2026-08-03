import { describe, expect, it } from "vitest";
import { shareCardAlt, shareModeCopy } from "@/app/components/ShareCardButton";
import type { Provenance } from "@/lib/types";

const DEMO: Provenance = {
  generationMode: "mock",
  evidenceMode: "cached-demo",
  degraded: false,
};

describe("share-card trust copy", () => {
  it("labels deterministic demo output without claiming a live AI panel", () => {
    expect(shareModeCopy(DEMO)).toMatchObject({
      badge: "DETERMINISTIC DEMO",
      altLabel: "deterministic demo panel",
    });
  });

  it("distinguishes live output from a degraded fallback", () => {
    expect(
      shareModeCopy({ ...DEMO, generationMode: "live", provider: "deepseek" }),
    ).toMatchObject({ badge: "LIVE AI PANEL", altLabel: "live AI panel" });
    expect(shareModeCopy({ ...DEMO, degraded: true })).toMatchObject({
      badge: "DEMO FALLBACK",
      altLabel: "deterministic demo fallback",
    });
  });

  it("describes the dynamic report content for assistive technology", () => {
    expect(
      shareCardAlt({
        score: 64,
        entryScore: 46,
        scorePath: [46, 54, 58, 60, 62, 63, 64],
        idea: "CoursePicker",
        locale: "en",
        label: "Still standing",
        rounds: 6,
        provenance: DEMO,
      }),
    ).toContain(
      "PitchSlayer rehearsal report: Still standing, 64 out of 100 after 6 rounds, deterministic demo panel.",
    );
  });

  it("uses Chinese trust copy and score provenance for a Chinese report", () => {
    expect(shareModeCopy(DEMO, "zh-CN")).toMatchObject({
      badge: "确定性演示",
      altLabel: "确定性演示评审团",
    });
    expect(
      shareCardAlt({
        score: 64,
        entryScore: 46,
        scorePath: [46, 54, 58, 60, 62, 63, 64],
        idea: "留学生选课助手",
        locale: "zh-CN",
        label: "仍然站得住",
        rounds: 6,
        provenance: DEMO,
      }),
    ).toContain("入场 46 分，经过 6 轮后最终 64 分，确定性演示评审团");
  });
});
