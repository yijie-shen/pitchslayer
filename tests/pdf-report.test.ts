import { describe, expect, it } from "vitest";
import {
  pdfEvidenceAuditRecord,
  pdfReportFilename,
  pdfReportModeCopy,
} from "@/lib/pdf-report";
import { mockVerdict } from "@/lib/mock";
import { RUBRIC_VERSION, type BriefSnapshot, type Provenance } from "@/lib/types";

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

  it("exports the frozen v3 F1 snapshot, actual verdict, rubric, and full next experiment", () => {
    const brief = {
      idea: "Constraint-aware degree planner",
      targetUser: "International students planning graduation",
      currentAlternative: "Spreadsheets and adviser appointments",
      ventureStage: "validate",
      evidenceKind: "interview",
      evidenceCount: 12,
      evidenceDirection: "supports",
      evidenceSummary:
        "Twelve students described prerequisite and visa timing conflicts; nine had rebuilt a plan manually.",
    } satisfies BriefSnapshot;
    const verdict = mockVerdict(brief.idea, brief.targetUser, {}, brief);

    const audit = pdfEvidenceAuditRecord({ brief, verdict });

    expect(audit).toMatchObject({
      schemaVersion: 3,
      rubricVersion: RUBRIC_VERSION,
      verdict: verdict.verdict,
      submittedEvidence: {
        referenceId: "F1",
        selfReported: true,
        frozenForVerdict: true,
        stage: "validate",
        evidenceKind: "interview",
        evidenceLevel: 2,
        evidenceCount: 12,
        evidenceDirection: "supports",
        evidenceSummary: brief.evidenceSummary,
        currentAlternative: brief.currentAlternative,
      },
    });
    expect(audit.nextExperiment).toEqual({
      hypothesis: verdict.nextExperiment?.hypothesis,
      method: verdict.nextExperiment?.method,
      metric: verdict.nextExperiment?.metric,
      passThreshold: verdict.nextExperiment?.passThreshold,
      failThreshold: verdict.nextExperiment?.failThreshold,
      timebox: verdict.nextExperiment?.timebox,
    });
  });
});
