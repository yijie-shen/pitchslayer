import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { seedCompletedArenaContext } from "./helpers";

const cases = [
  {
    name: "zh-mixed",
    locale: "zh-CN" as const,
    scorePath: [46, 54, 58, 60, 62, 63, 64],
    critique:
      "你区分了与现有免费工具的差异，也提供了访谈信号，但样本仍然偏小，且尚未用真实付费转化或留存数据证明定价合理。",
  },
  {
    name: "en-strong",
    locale: "en" as const,
    scorePath: [70, 78, 82, 84, 86, 87, 88],
    critique:
      "You named the buyer, the switching trigger, and the measured pilot result. The remaining risk is whether the evidence repeats beyond the first university cohort.",
  },
  {
    name: "en-weak",
    locale: "en" as const,
    scorePath: [40, 37, 35, 33, 32, 31, 30],
    critique:
      "The answer still relies on intention rather than observed behavior. No named user, measurable switching event, or verified delivery constraint supports the claim.",
  },
] as const;

for (const item of cases) {
  test(`share card visual remains stable for ${item.name}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One canonical raster is sufficient.");
    test.setTimeout(30_000);
    await seedCompletedArenaContext(page, item);
    await page.goto("/arena");

    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: item.locale === "zh-CN" ? "分享卡片" : "Share card" })
      .click();
    const download = await downloadPromise;
    const path = await download.path();
    if (!path) throw new Error("The share-card download did not expose a local file.");
    const png = await readFile(path);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBe(1350);
    expect(png.byteLength).toBeGreaterThan(30_000);
    await page.setViewportSize({ width: 1080, height: 1350 });
    await page.setContent(
      '<style>html,body{margin:0;width:1080px;height:1350px;overflow:hidden}img{display:block;width:1080px;height:1350px}</style><img alt="Share card visual regression">',
    );
    const image = page.getByRole("img", { name: "Share card visual regression" });
    await image.evaluate(
      (element, source) => element.setAttribute("src", source),
      `data:image/png;base64,${png.toString("base64")}`,
    );
    await expect(image).toBeVisible();
    await expect(page).toHaveScreenshot(`share-card-${item.name}.png`, {
      animations: "disabled",
      caret: "hide",
      maxDiffPixelRatio: 0.0005,
    });
  });
}
