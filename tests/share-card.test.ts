import { describe, expect, it } from "vitest";
import {
  defenseStamp,
  shareCardAlt,
  shareModeCopy,
} from "@/app/components/ShareCardButton";
import type { Provenance } from "@/lib/types";

const DEMO: Provenance = {
  generationMode: "mock",
  evidenceMode: "cached-demo",
  degraded: false,
};

describe("share-card trust copy", () => {
  it("never translates a defense score into a venture verdict", () => {
    expect(defenseStamp(88)).toBe("DEFENSE ≥ 80");
    expect(defenseStamp(64)).toBe("KEEP REHEARSING");
    expect(defenseStamp(30)).toBe("DEFENSE NEEDS WORK");
    expect([defenseStamp(88), defenseStamp(64), defenseStamp(30)].join(" ")).not.toMatch(
      /BUILD|TEST|PIVOT|KILL/,
    );
  });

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
        entryScore: 50,
        scorePath: [50, 54, 58, 60, 62, 63, 64],
        idea: "CoursePicker",
        ventureVerdict: "TEST",
        locale: "en",
        label: "Still standing",
        rounds: 6,
        provenance: DEMO,
      }),
    ).toContain(
      "PitchSlayer report: venture evidence verdict TEST. Defense rehearsal: Still standing, entry 50, final 64 out of 100 after 6 rounds, deterministic demo panel.",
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
        entryScore: 50,
        scorePath: [50, 54, 58, 60, 62, 63, 64],
        idea: "留学生选课助手",
        ventureVerdict: "TEST",
        locale: "zh-CN",
        label: "仍然站得住",
        rounds: 6,
        provenance: DEMO,
      }),
    ).toContain("创业证据判定 TEST。答辩演练：仍然站得住，入场 50 分，经过 6 轮后最终 64/100，确定性演示评审团");
  });
});
