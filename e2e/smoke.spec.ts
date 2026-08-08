import { expect, test } from "@playwright/test";
import {
  expectDeterministicOpeningQuestion,
  sampleBrief,
  seedArenaContext,
} from "./helpers";

test("sample brief reaches a deterministic verdict and defense room", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  const validate = page.getByRole("button", { name: "Run verdict" });
  await expect(validate).toBeDisabled();

  await page.getByRole("button", { name: "Load sample" }).click();
  await expect(page.getByLabel(/Your startup idea/i)).toHaveValue(sampleBrief.idea);
  await expect(page.getByLabel(/Target user/i)).toHaveValue(sampleBrief.targetUser);
  await expect(validate).toBeEnabled();

  await validate.click();
  await expect(page.getByText("TEST", { exact: true })).toBeVisible();
  await expect(page.locator('aside[aria-label="Evidence provenance"] a')).toHaveCount(4);
  const evidenceGapMap = page.getByTestId("evidence-gap-map");
  await expect(page.getByRole("heading", { name: "Evidence gap map" })).toBeVisible();
  await expect(evidenceGapMap.locator(":scope > li")).toHaveCount(5);
  const customerProblem = evidenceGapMap.locator('[data-domain="customerProblem"]');
  await expect(customerProblem).toHaveAttribute("data-observed-level", "0");
  await expect(customerProblem).toHaveAttribute("data-required-level", "2");

  await page.getByRole("button", { name: /Enter (defense room|arena)/i }).click();
  await expect(page).toHaveURL(/\/arena$/);
  await expectDeterministicOpeningQuestion(page);
  // Evidence-gated verdicts enter the separate defense rehearsal at neutral 50.
  await expect(page.getByRole("meter", { name: "Current panel score" })).toHaveAttribute(
    "aria-valuenow",
    "50",
  );
});

test("verdict failure keeps the brief recoverable", async ({ page }) => {
  await page.route("**/api/verdict", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        code: "NETWORK_ERROR",
        message: "The verdict service is unavailable.",
        retryable: true,
      }),
    }),
  );
  await page.goto("/");
  await page.getByLabel(/Your startup idea/i).fill(sampleBrief.idea);
  await page.getByLabel(/Target user/i).fill(sampleBrief.targetUser);

  await page.getByRole("button", { name: "Run verdict" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "The verdict service is unavailable. Try again." }),
  ).toBeVisible();
  await expect(page.getByLabel(/Your startup idea/i)).toHaveValue(sampleBrief.idea);
  await expect(page.getByLabel(/Target user/i)).toHaveValue(sampleBrief.targetUser);
});

test("returning from loading or verdict restores focus to the brief", async ({ page }) => {
  await page.route("**/api/verdict", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.continue().catch(() => undefined);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Load sample" }).click();
  await page.getByRole("button", { name: "Run verdict" }).click();
  const cancel = page.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeVisible();
  await cancel.dispatchEvent("click");
  await expect(page.getByLabel(/Your startup idea/i)).toBeFocused();
  await page.unroute("**/api/verdict");

  await page.getByRole("button", { name: "Run verdict" }).click();
  await expect(page.getByText("TEST", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit brief" }).click();
  await expect(page.getByLabel(/Your startup idea/i)).toBeFocused();
});

test("direct arena visit has a recovery path", async ({ page }) => {
  await page.goto("/arena");

  await expect(
    page.getByRole("heading", { level: 1, name: "Validate an idea before entering defense." }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Return to intake" })).toHaveAttribute("href", "/");
});

test("arena scores an answer and advances the round", async ({ page }) => {
  await seedArenaContext(page);
  await page.goto("/arena");
  await expectDeterministicOpeningQuestion(page);

  await page
    .getByLabel("Your answer")
    .fill(
      "I interviewed 12 F-1 students because generic tools missed visa and transit constraints before booking.",
    );
  await page.getByRole("button", { name: "Score Answer" }).click();

  await expect(page.getByText(/^6\/10/).first()).toBeVisible();
  await expect(page.getByRole("meter", { name: "Current panel score" })).toHaveAttribute(
    "aria-valuenow",
    "53",
  );
  await expect(page.getByLabel("Defense score trajectory")).toContainText("Entry 50");
  await expect(page.getByLabel("Defense score trajectory")).toContainText("Round +3");
  await expect(page.getByText("Q2/6", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /I'm your target user and I'm busy/i }),
  ).toBeVisible();
});

test("Chinese brief stays Chinese through verdict, six defense rounds, report, and Hall entry", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await page.getByLabel("Your startup idea").fill(
    "一款面向美国大学中国留学生的AI选课与毕业规划助手，可以检查课程目录、先修要求、签证约束和学分。",
  );
  await page.getByLabel("目标用户").fill("需要规划转专业或按时毕业的中国留学生");
  await expect(page.locator("main")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByText("简报已锁定")).toBeVisible();
  await page.getByRole("button", { name: "生成判决" }).click();
  await expect(page.getByText("TEST", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("残酷真相")).toBeVisible();
  await page.getByRole("button", { name: "进入答辩室" }).click();
  await expect(page.getByRole("heading", { name: /前一百名用户为什么会切换/ })).toBeVisible({
    timeout: 20_000,
  });

  for (let round = 1; round <= 6; round += 1) {
    await page
      .getByLabel("你的回答")
      .fill(
        `第${round}轮：我们已记录12名留学生的课程规划过程，并会用两周试点验证先修检查、学分缺口和毕业时间预警。`,
      );
    await page.getByRole("button", { name: "提交评分" }).click();
    if (round < 6) {
      await expect(page.getByText(`Q${round + 1}/6`, { exact: true })).toBeVisible();
    }
  }

  await expect(page.getByRole("heading", { name: /仍然站得住|可以上桌|上桌前继续排练/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "分享卡片" })).toBeVisible();
  await page.goto("/hall?lang=zh-CN");
  await expect(page.getByRole("heading", { name: "退役的加权规则当时输出了什么？" })).toBeVisible();
});
