import { expect, type Page, type TestInfo } from "@playwright/test";
import { mockNextQuestion, mockVerdict } from "../lib/mock";
import {
  AGENTS,
  DEFENSE_ENTRY_SCORE,
  SCORE_MODEL,
  type BriefSnapshot,
  type QA,
} from "../lib/types";

export const sampleBrief = {
  idea: "Visa-aware travel planner for international students",
  targetUser: "F-1 students at US universities",
};

const sampleVerdict = mockVerdict(sampleBrief.idea, sampleBrief.targetUser);
const sampleSessionContext = {
  // The top-level brief fields keep this fixture compatible with the pre-v1 reader.
  ...sampleBrief,
  version: 1,
  brief: sampleBrief,
  verdict: sampleVerdict,
  provenance: sampleVerdict.provenance,
};

export async function seedArenaContext(page: Page): Promise<void> {
  await page.addInitScript((context) => {
    window.sessionStorage.setItem("ps_ctx", JSON.stringify(context));
  }, sampleSessionContext);
}

interface CompletedArenaOptions {
  locale: "en" | "zh-CN";
  scorePath: readonly number[];
  critique: string;
}

export async function seedCompletedArenaContext(
  page: Page,
  { locale, scorePath, critique }: CompletedArenaOptions,
): Promise<void> {
  const zh = locale === "zh-CN";
  const brief: BriefSnapshot = zh
    ? {
        idea: "面向美国大学中国留学生的AI选课与毕业规划助手",
        targetUser: "需要规划转专业、签证约束或按时毕业，但不愿频繁预约学业顾问的中国留学生",
        currentAlternative: "Excel 课程表、学校目录与临时预约学业顾问",
        ventureStage: "validate",
        evidenceKind: "interview",
        evidenceCount: 12,
        evidenceDirection: "supports",
        evidenceSummary:
          "12 名学生描述了先修、签证与毕业时间冲突，其中 9 人曾手工重做完整课程计划。",
      }
    : {
        idea: "Constraint-aware course planning for international students",
        targetUser: "University students balancing prerequisites, visa rules, and graduation dates",
        currentAlternative: "Spreadsheet checklists, course catalogs, and adviser appointments",
        ventureStage: "validate",
        evidenceKind: "interview",
        evidenceCount: 12,
        evidenceDirection: "supports",
        evidenceSummary:
          "Twelve students described prerequisite and visa-timing conflicts; nine had manually rebuilt a full course plan.",
      };
  if (scorePath[0] !== DEFENSE_ENTRY_SCORE) {
    throw new Error(`v3 completed-arena fixtures must start from the neutral ${DEFENSE_ENTRY_SCORE}`);
  }
  const verdict = mockVerdict(brief.idea, brief.targetUser, {}, brief);
  const history: QA[] = Array.from({ length: 6 }, (_, index) => {
    const question = mockNextQuestion(index, locale);
    return {
      agent: AGENTS[index % AGENTS.length],
      question: question.question,
      answer: zh
        ? `第${index + 1}轮回答：我们记录了12名学生的真实规划过程，并用两周试点验证关键约束。`
        : `Round ${index + 1}: twelve interviews and a measured pilot support the defense.`,
      score: 7,
      critique,
    };
  });
  const contextKey = JSON.stringify([brief.idea, brief.targetUser, ""]);
  const context = {
    ...brief,
    version: 1,
    brief,
    verdict,
    provenance: verdict.provenance,
    combat: {
      version: 2,
      scoreModel: SCORE_MODEL,
      scorePath: [...scorePath],
      contextKey,
      score: scorePath.at(-1),
      history,
      pending: null,
      thread: [],
      answer: "",
      done: true,
      provenance: verdict.provenance,
    },
  };
  await page.addInitScript((stored) => {
    window.sessionStorage.setItem("ps_ctx", JSON.stringify(stored));
  }, context);
}

export async function seedLegacyCompletedArenaContext(page: Page): Promise<void> {
  const brief = {
    idea: "A legacy founder rehearsal brief",
    targetUser: "first-time founders",
  };
  const legacyVerdict = {
    ...mockVerdict(brief.idea, brief.targetUser),
    assessment: undefined,
  };
  const verdict = {
    ...legacyVerdict,
    scorecard: {
      pain: 4,
      differentiation: 4,
      feasibility: 5,
      substitutionResistance: 5,
      demoPotential: 5,
    },
  };
  const history: QA[] = Array.from({ length: 6 }, (_, index) => {
    const question = mockNextQuestion(index);
    return {
      agent: question.agent,
      question: question.question,
      answer: `Legacy answer ${index + 1}`,
      score: 7,
      critique: "Legacy critique preserved exactly.",
    };
  });
  const context = {
    ...brief,
    version: 1,
    brief,
    verdict,
    provenance: verdict.provenance,
    combat: {
      version: 1,
      contextKey: JSON.stringify([brief.idea, brief.targetUser, ""]),
      score: 46,
      history,
      pending: null,
      thread: [],
      answer: "",
      done: true,
      provenance: verdict.provenance,
    },
  };
  await page.addInitScript((stored) => {
    window.sessionStorage.setItem("ps_ctx", JSON.stringify(stored));
  }, context);
}

export async function expectDeterministicOpeningQuestion(
  page: Page,
  timeout = 10_000,
): Promise<void> {
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /first hundred users.*why exactly do they switch/i,
    }),
  ).toBeVisible({ timeout });
}

export async function attachPageScreenshot(
  page: Page,
  testInfo: TestInfo,
  name: string,
): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
  const screenshotStyles = await page.addStyleTag({
    content: `
      .skip-link:not(:focus),
      nextjs-portal,
      [data-next-badge-root],
      [data-nextjs-toast] {
        display: none !important;
      }
    `,
  });
  try {
    await page.screenshot({
      animations: "disabled",
      caret: "hide",
      fullPage: true,
      path,
    });
  } finally {
    await screenshotStyles.evaluate((element) => element.parentNode?.removeChild(element));
  }

  await testInfo.attach(name, { path, contentType: "image/png" });
}

export async function expectNoHorizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() =>
    Math.max(
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      document.body.scrollWidth - document.body.clientWidth,
    ),
  );
}
