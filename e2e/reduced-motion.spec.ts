import { expect, test } from "@playwright/test";

test("reduced-motion users retain a fully usable intake", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().toLowerCase().includes("hydrated")) {
      hydrationErrors.push(message.text());
    }
  });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Load sample" })).toBeEnabled();
  await expect(page.locator("[data-landing-hero]")).toHaveAttribute(
    "data-reduced-motion",
    "true",
  );
  await expect(page.locator("[data-cinematic-intro]")).toHaveCSS("display", "none");
  expect(
    await page
      .locator("[data-cinematic-intro] video")
      .evaluate((video) => (video as HTMLVideoElement).paused),
  ).toBe(true);
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(
    true,
  );

  await page.getByRole("button", { name: "Load sample" }).click();
  await expect(page.getByRole("button", { name: "Run verdict" })).toBeEnabled();
  expect(hydrationErrors, "reduced-motion hydration errors").toEqual([]);
});
