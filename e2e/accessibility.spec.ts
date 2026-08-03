import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { expectDeterministicOpeningQuestion, seedArenaContext } from "./helpers";

test.beforeEach(async ({ page }) => {
  // Axe must audit the settled presentation, not a mid-entrance frame: text
  // fading in at fractional opacity reads as a false contrast failure.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

async function expectNoSeriousAccessibilityViolations(
  page: Page,
  testInfo: TestInfo,
): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "critical" || violation.impact === "serious",
  );

  if (serious.length > 0) {
    await testInfo.attach("axe-results", {
      body: JSON.stringify(serious, null, 2),
      contentType: "application/json",
    });
  }

  expect(serious, "serious or critical axe violations").toEqual([]);
}

async function waitForIntakeReady(page: Page): Promise<void> {
  await expect(page.locator('main[data-phase="intake"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Load sample" })).toBeEnabled();
}

async function waitForVerdictEntrance(page: Page): Promise<void> {
  await expect(page.locator('main[data-phase="verdict"]')).toBeVisible();
  const enterDefense = page.getByRole("button", { name: "Enter defense room" });
  await expect(enterDefense).toBeVisible();
  await expect(enterDefense.locator("..")).toHaveCSS("opacity", "1");
}

test("idea intake and verdict meet the WCAG AA automated baseline", async ({ page }, testInfo) => {
  await page.goto("/");
  await waitForIntakeReady(page);
  await expectNoSeriousAccessibilityViolations(page, testInfo);

  await page.getByRole("button", { name: "Load sample" }).click();
  await page.getByRole("button", { name: "Run verdict" }).click();
  await expect(page.getByText("BUILD", { exact: true })).toBeVisible();
  await waitForVerdictEntrance(page);
  await expectNoSeriousAccessibilityViolations(page, testInfo);
});

test("arena empty state meets the WCAG AA automated baseline", async ({ page }, testInfo) => {
  await page.goto("/arena");
  await expect(
    page.getByRole("heading", { level: 1, name: "Validate an idea before entering defense." }),
  ).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page, testInfo);
});

test("arena active state meets the WCAG AA automated baseline", async ({ page }, testInfo) => {
  await seedArenaContext(page);
  await page.goto("/arena");
  await expectDeterministicOpeningQuestion(page);
  await expectNoSeriousAccessibilityViolations(page, testInfo);
});

test("arena remains accessible after an answer is scored", async ({ page }, testInfo) => {
  await seedArenaContext(page);
  await page.goto("/arena");
  await expectDeterministicOpeningQuestion(page);

  await page
    .getByLabel("Your answer")
    .fill(
      "I interviewed 12 F-1 students because generic tools missed visa and transit constraints before booking.",
    );
  await page.getByRole("button", { name: "Score Answer" }).click();

  await expect(page.getByText("Q2/6", { exact: true })).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page, testInfo);
});

test("survival report meets the WCAG AA automated baseline", async ({ page }, testInfo) => {
  await seedArenaContext(page);
  await page.goto("/arena");
  await expectDeterministicOpeningQuestion(page);

  for (let round = 1; round <= 6; round += 1) {
    await page
      .getByLabel("Your answer")
      .fill(
        `Round ${round}: 12 interviews showed visa timing and total trip cost are the urgent constraints. We will prove the result with a four-week pilot.`,
      );
    await page.getByRole("button", { name: "Score Answer" }).click();
  }

  await expect(page.getByRole("heading", { level: 1, name: /room|standing|rehearse/i })).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page, testInfo);
});

test("hall archive meets the WCAG AA automated baseline", async ({ page }, testInfo) => {
  await page.goto("/hall");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page, testInfo);
});

test("courtroom focus rings and neutral score remain explicit", async ({ page }) => {
  await page.goto("/arena");
  const returnToIntake = page.getByRole("link", { name: "Return to intake" });
  await returnToIntake.focus();
  await expect(returnToIntake).toHaveCSS("outline-color", "rgb(26, 23, 19)");

  await seedArenaContext(page);
  await page.goto("/arena");
  await expectDeterministicOpeningQuestion(page);
  await expect(page.getByRole("meter", { name: "Current panel score" })).toHaveCSS(
    "color",
    "rgb(243, 238, 227)",
  );

  await page.getByLabel("Your answer").fill("A quantified answer that enables scoring.");
  const scoreAnswer = page.getByRole("button", { name: "Score Answer" });
  await scoreAnswer.focus();
  await expect(scoreAnswer).toHaveCSS("outline-color", "rgb(26, 23, 19)");
});

test("keyboard users can reveal and activate the skip link", async ({ page }) => {
  await page.goto("/");
  await waitForIntakeReady(page);

  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Skip to content" });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
});
