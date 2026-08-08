import { expect, test, type Page } from "@playwright/test";
import {
  attachPageScreenshot,
  expectDeterministicOpeningQuestion,
  expectNoHorizontalOverflow,
  seedArenaContext,
} from "./helpers";

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  // Full-page capture does not need a live render loop. A static WebGL frame
  // keeps the scene visible while avoiding GPU contention across workers.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

async function expectUnfocusedSkipLinkOffscreen(page: Page) {
  const bottom = await page
    .locator(".skip-link")
    .evaluate((element) => element.getBoundingClientRect().bottom);
  expect(bottom).toBeLessThanOrEqual(0);
}

test("idea intake remains legible without horizontal clipping", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.locator('main[data-phase="intake"]')).toBeVisible();

  await expectUnfocusedSkipLinkOffscreen(page);
  expect(await expectNoHorizontalOverflow(page)).toBeLessThanOrEqual(1);
  await attachPageScreenshot(page, testInfo, `intake-${testInfo.project.name}`);
});

test("verdict remains legible without horizontal clipping", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Load sample" }).click();
  await page.getByRole("button", { name: "Run verdict" }).click();

  await expect(page.locator('main[data-phase="verdict"]')).toBeVisible();
  const enterDefense = page.getByRole("button", { name: "Enter defense room" });
  await expect(enterDefense).toBeVisible();
  await expect(enterDefense).toBeInViewport();
  await expect(enterDefense.locator("..")).toHaveCSS("opacity", "1");

  const evidenceGapMap = page.getByRole("region", { name: "Evidence gap map" });
  await evidenceGapMap.scrollIntoViewIfNeeded();
  await expect(evidenceGapMap).toBeVisible();
  await evidenceGapMap.screenshot({
    animations: "disabled",
    caret: "hide",
    path: testInfo.outputPath(`evidence-gap-map-${testInfo.project.name}.png`),
  });

  await expectUnfocusedSkipLinkOffscreen(page);
  expect(await expectNoHorizontalOverflow(page)).toBeLessThanOrEqual(1);
  await attachPageScreenshot(page, testInfo, `verdict-${testInfo.project.name}`);
});

test("active arena remains legible without horizontal clipping", async ({ page }, testInfo) => {
  await seedArenaContext(page);
  await page.goto("/arena");
  await expectDeterministicOpeningQuestion(page);

  await expectUnfocusedSkipLinkOffscreen(page);
  expect(await expectNoHorizontalOverflow(page)).toBeLessThanOrEqual(1);
  await attachPageScreenshot(page, testInfo, `arena-${testInfo.project.name}`);
});

test("survival report remains legible without horizontal clipping", async ({ page }, testInfo) => {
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
  await expectUnfocusedSkipLinkOffscreen(page);
  expect(await expectNoHorizontalOverflow(page)).toBeLessThanOrEqual(1);
  await attachPageScreenshot(page, testInfo, `report-${testInfo.project.name}`);
});

test("hall archive remains legible without horizontal clipping", async ({ page }, testInfo) => {
  await page.goto("/hall");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await expectUnfocusedSkipLinkOffscreen(page);
  expect(await expectNoHorizontalOverflow(page)).toBeLessThanOrEqual(1);
  await attachPageScreenshot(page, testInfo, `hall-${testInfo.project.name}`);
});

test("courtroom flow stays responsive at 320, 768, and 1024 pixels", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "One responsive matrix is sufficient.");

  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Load sample" }).click();
  await page.getByRole("button", { name: "Run verdict" }).click();
  await expect(page.getByRole("button", { name: "Enter defense room" })).toBeVisible();

  for (const width of [1024, 768, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 844 : 900 });
    expect(await expectNoHorizontalOverflow(page)).toBeLessThanOrEqual(1);
  }

  await page.setViewportSize({ width: 1024, height: 900 });
  await page.getByRole("button", { name: "Enter defense room" }).click();
  await expectDeterministicOpeningQuestion(page);

  for (const width of [1024, 768, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 844 : 900 });
    expect(await expectNoHorizontalOverflow(page)).toBeLessThanOrEqual(1);
  }
});
