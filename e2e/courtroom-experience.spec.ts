import { expect, test } from "@playwright/test";

test("landing controls steer the persistent courtroom and reveal intake", async ({ page }) => {
  await page.goto("/");

  const scene = page.locator('[data-webgl]');
  await expect(scene).toHaveCount(1);
  await expect(scene).toHaveAttribute("data-active", "true");
  await expect(scene).toHaveAttribute("data-phase", "intake");

  const hero = page.locator("[data-landing-hero]");
  const intro = page.locator("[data-cinematic-intro]");
  const film = intro.locator("video");
  await expect(intro).toHaveCount(1);
  await expect(film).toHaveAttribute("playsinline", "");
  await expect(film).not.toHaveAttribute("loop", "");
  await expect(film.locator('source[src="/assets/courtroom-hero-4k.mp4"]')).toHaveCount(1);
  await expect(film.locator('source[src="/assets/courtroom-hero-1080.mp4"]')).toHaveCount(1);
  await expect(
    film.locator('source[src="/assets/courtroom-hero-4k.mp4"]'),
  ).toHaveAttribute("media", "(min-width: 2560px)");
  await expect(hero).not.toHaveAttribute("data-entered", "true");
  await expect(hero).toHaveAttribute("data-intro-state", "playing");

  const marcus = page.getByRole("button", { name: "Marcus Venture lens" });
  const priya = page.getByRole("button", { name: "Priya Customer truth" });
  await expect(marcus).toHaveAttribute("aria-pressed", "false");
  await expect(marcus).toBeDisabled();
  await film.evaluate((video) => video.dispatchEvent(new Event("ended")));
  await expect(hero).toHaveAttribute("data-interactive", "true");
  await expect(hero).toHaveAttribute("data-entered", "true");
  await expect(intro).toHaveCSS("opacity", "0");
  await expect(hero).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(marcus).toBeEnabled();
  await marcus.click();
  await expect(marcus).toHaveAttribute("aria-pressed", "true");
  await priya.click();
  await expect(marcus).toHaveAttribute("aria-pressed", "false");
  await expect(priya).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Submit the case" }).click();
  await expect(page.locator("#pressure-test")).toBeInViewport();

  await page.goto("/hall");
  await expect(page.locator('[data-webgl]')).toHaveCount(0);
});

test("a failed cinematic asset falls through to a usable 3D court", async ({ page }) => {
  await page.route("**/assets/courtroom-hero-*.mp4", (route) => route.abort());
  await page.goto("/");

  const hero = page.locator("[data-landing-hero]");
  await expect(hero).toHaveAttribute("data-film-failed", "true");
  await expect(hero).toHaveAttribute("data-interactive", "true");
  await expect(page.locator("[data-cinematic-intro]")).toHaveCSS("opacity", "0");
  await expect(page.getByRole("button", { name: "Marcus Venture lens" })).toBeEnabled();
});

test("the central case file supports direct manipulation when WebGL is available", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Mouse drag is covered once on desktop.");
  await page.setViewportSize({ width: 1200, height: 759 });
  await page.goto("/");

  const scene = page.locator('[data-webgl]');
  await expect(scene).toHaveCount(1);
  if ((await scene.getAttribute("data-webgl")) !== "ready") {
    test.skip(true, "This browser is exercising the static WebGL fallback.");
  }

  await page.mouse.move(600, 455);
  await page.mouse.down();
  await page.mouse.move(735, 390, { steps: 6 });
  await expect(scene).toHaveAttribute("data-dragging", "true");
  await page.mouse.up();
  await expect(scene).toHaveAttribute("data-dragging", "false");
});
