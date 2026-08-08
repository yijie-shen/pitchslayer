import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import {
  expectDeterministicOpeningQuestion,
  seedArenaContext,
  seedCompletedArenaContext,
} from "./helpers";

test.describe.configure({ mode: "serial" });

async function reachSurvivalReport(page: Page): Promise<void> {
  await seedArenaContext(page);
  await page.goto("/arena");
  await expectDeterministicOpeningQuestion(page, 20_000);

  for (let round = 1; round <= 6; round += 1) {
    await page
      .getByLabel("Your answer")
      .fill(
        `Round ${round}: Interviews identified visa timing and total trip cost as the urgent constraints, and a four-week pilot will test the result.`,
      );
    await page.getByRole("button", { name: "Score Answer" }).click();
    if (round < 6) {
      await expect(page.getByText(`Q${round + 1}/6`, { exact: true })).toBeVisible();
    }
  }

  await expect(page.getByRole("button", { name: "Share card" })).toBeVisible();
}

test("public-facing routes disclose their evidence and scoring limits", async ({ page, request }) => {
  await page.goto("/");
  const disclosure = page.getByText(
    /sent to the configured AI provider for analysis.*query derived from your brief/i,
  );
  await expect(disclosure).toBeVisible();
  await expect(disclosure).toBeInViewport();
  await expect(page.getByRole("link", { name: "Feedback" })).toHaveAttribute(
    "href",
    /github\.com\/yijie-shen\/pitchslayer\/issues\/new\?template=feedback\.yml/,
  );

  await page.getByRole("button", { name: "Load sample" }).click();
  await page.getByRole("button", { name: "Run verdict" }).click();
  const submittedSnapshot = page.getByTestId("submitted-evidence-snapshot");
  await expect(submittedSnapshot).toBeVisible();
  await expect(submittedSnapshot).toContainText("F1 · Self-reported · Frozen for this verdict");
  await expect(submittedSnapshot).toContainText("Explore");
  await expect(submittedSnapshot).toContainText("Claim only (E0)");
  await expect(submittedSnapshot).toContainText("Untested");
  await expect(submittedSnapshot).toContainText(
    "Google Search, ChatGPT, and university international offices",
  );
  await expect(submittedSnapshot).toContainText("No observation submitted");

  await page.goto("/methodology");
  await expect(page).toHaveTitle("Evidence-gated methodology | PitchSlayer");
  await expect(page.getByRole("heading", { name: "What is externally grounded" })).toBeVisible();
  await expect(page.getByText(/no expert blind-rating agreement study/i)).toBeVisible();
  await expect(page.getByText(/Shared evidence ladder E0.E4/i)).toBeVisible();
  await expect(page.getByText(/not a weighted venture score or success probability/i)).toBeVisible();

  await page.goto("/hall");
  await expect(page).toHaveTitle("Legacy weighted-v2 archive | PitchSlayer");
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    "https://pitchslayer.vercel.app/hall",
  );
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    /legacy archive/i,
  );
  await expect(page.getByText(/blind benchmark, an accuracy study/i)).toBeVisible();
  await expect(page.getByText(/hindsight, and selection bias/i)).toBeVisible();
  await expect(page.getByRole("link", { name: /^Source:/ })).toHaveCount(4);

  await page.goto("/route-that-does-not-exist");
  await expect(page).toHaveTitle("Page not found | PitchSlayer");
  await expect(page.getByRole("heading", { name: "This page has no case file." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Return to intake" })).toBeVisible();

  const image = await request.get("/opengraph-image");
  expect(image.ok()).toBe(true);
  expect(image.headers()["content-type"]).toContain("image/png");
  expect((await image.body()).byteLength).toBeGreaterThan(10_000);

  const robots = await request.get("/robots.txt");
  expect(robots.ok()).toBe(true);
  expect(await robots.text()).toContain("Sitemap: https://pitchslayer.vercel.app/sitemap.xml");

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).toContain("https://pitchslayer.vercel.app/methodology");
});

test("desktop share downloads directly without opening native share", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop behavior only.");
  test.setTimeout(60_000);

  await page.addInitScript(() => {
    const state = window as typeof window & { __nativeShareCalls?: number };
    state.__nativeShareCalls = 0;
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: () => {
        state.__nativeShareCalls = (state.__nativeShareCalls ?? 0) + 1;
        return new Promise<void>(() => undefined);
      },
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => true,
    });
  });

  await reachSurvivalReport(page);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Share card" }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe("pitchslayer-report.png");
  await expect(page.getByRole("button", { name: "Downloaded" })).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as typeof window & { __nativeShareCalls?: number }).__nativeShareCalls,
    ),
  ).toBe(0);
});

test("desktop PDF export downloads a valid two-page report", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop behavior only.");
  test.setTimeout(60_000);

  await reachSurvivalReport(page);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(
    /^pitchslayer-visa-aware-travel-planner-for-intern-\d{4}-\d{2}-\d{2}\.pdf$/,
  );
  await expect(page.getByRole("button", { name: "PDF downloaded" })).toBeVisible();
  const artifactPath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(artifactPath);
  const bytes = await readFile(artifactPath);
  expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
  const document = await PDFDocument.load(bytes);
  expect(document.getPageCount()).toBe(2);
  expect(document.getTitle()).toContain("Visa-aware travel planner");
  expect(document.getSubject()).toContain("evidence export v3");
  expect(document.getSubject()).toContain("venture-evidence-gate-");
  expect(document.getSubject()).toContain("verdict TEST");
  expect(document.getKeywords()).toContain("F1:self-reported");
});

test("Chinese PDF export keeps localized report metadata", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop behavior only.");
  test.setTimeout(45_000);

  await seedCompletedArenaContext(page, {
    locale: "zh-CN",
    scorePath: [50, 54, 57, 61, 64, 66, 68],
    critique: "论点更具体了，但还需要说明访谈对象、样本数量和可复现的数据来源。",
  });
  await page.goto("/arena?lang=zh-CN");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出 PDF" }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(
    /^pitchslayer-ai-\d{4}-\d{2}-\d{2}\.pdf$/,
  );
  const artifactPath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(artifactPath);
  const bytes = await readFile(artifactPath);
  const document = await PDFDocument.load(bytes);
  expect(document.getPageCount()).toBe(2);
  expect(document.getTitle()).toContain("中国留学生");
});

test("stalled mobile PDF share falls back to an accessible open dialog", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile behavior only.");
  test.setTimeout(45_000);

  await page.addInitScript(() => {
    (window as typeof window & { __pitchPdfShareTimeoutMs?: number }).__pitchPdfShareTimeoutMs = 50;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () =>
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: () => new Promise<void>(() => undefined),
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => true,
    });
  });
  await seedCompletedArenaContext(page, {
    locale: "en",
    scorePath: [50, 54, 57, 61, 64, 66, 68],
    critique: "Name the interview sample and attach one reproducible source.",
  });
  await page.goto("/arena");
  const trigger = page.getByRole("button", { name: "Download PDF" });
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Your two-page defense report is ready." });
  await expect(dialog).toBeVisible({ timeout: 12_000 });
  expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(true);
  const close = page.getByRole("button", { name: "Close" });
  const open = page.getByRole("link", { name: "Open or save PDF" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(open).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("stalled mobile share falls back to an accessible save dialog", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile behavior only.");
  test.setTimeout(45_000);

  await page.addInitScript(() => {
    (window as typeof window & { __pitchShareTimeoutMs?: number }).__pitchShareTimeoutMs = 50;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () =>
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: () => new Promise<void>(() => undefined),
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => true,
    });
  });

  await reachSurvivalReport(page);
  const trigger = page.getByRole("button", { name: "Share card" });
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Your rehearsal card is ready." });
  await expect(dialog).toBeVisible({ timeout: 12_000 });
  expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(true);
  await expect(dialog.locator("img")).toHaveAttribute(
    "alt",
    /PitchSlayer report: venture evidence verdict TEST\. Defense rehearsal: .* final .* out of 100 .* deterministic demo panel/i,
  );

  const close = page.getByRole("button", { name: "Close" });
  const tryDownload = page.getByRole("button", { name: "Try download" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(tryDownload).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
