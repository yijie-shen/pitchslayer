import { describe, expect, it } from "vitest";
import { pdfReportFilename, pdfReportModeCopy } from "@/lib/pdf-report";
import type { Provenance } from "@/lib/types";

const DEMO: Provenance = {
  generationMode: "mock",
  evidenceMode: "cached-demo",
  degraded: false,
};

describe("PDF report metadata", () => {
  it("creates a stable, compact shareable filename", () => {
    const date = new Date(2026, 6, 16);
    expect(pdfReportFilename("AI Course Planner for Students", date)).toBe(
      "pitchslayer-ai-course-planner-for-students-2026-07-16.pdf",
    );
    expect(pdfReportFilename("留学生选课助手", date)).toBe(
      "pitchslayer-rehearsal-2026-07-16.pdf",
    );
  });

  it("labels live, demo, and degraded generation honestly", () => {
    expect(pdfReportModeCopy(DEMO, "en")).toBe("Deterministic demo panel");
    expect(
      pdfReportModeCopy({ ...DEMO, generationMode: "live", provider: "deepseek" }, "en"),
    ).toBe("Live AI panel · DeepSeek");
    expect(pdfReportModeCopy({ ...DEMO, degraded: true }, "zh-CN")).toBe(
      "确定性备用评审",
    );
  });
});
