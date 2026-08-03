import { expect, test } from "@playwright/test";
import { expectDeterministicOpeningQuestion } from "./helpers";

test("critical verdict-to-arena flow has no console or page errors", async ({ page }, testInfo) => {
  const errors: Array<{ source: "console" | "page"; message: string }> = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push({ source: "console", message: message.text() });
    }
  });
  page.on("pageerror", (error) => {
    errors.push({ source: "page", message: error.message });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Load sample" }).click();
  await page.getByRole("button", { name: "Run verdict" }).click();
  await expect(page.getByText("BUILD", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Enter defense room" }).click();
  await expect(page).toHaveURL(/\/arena$/);
  await expectDeterministicOpeningQuestion(page);

  if (errors.length > 0) {
    await testInfo.attach("browser-errors", {
      body: JSON.stringify(errors, null, 2),
      contentType: "application/json",
    });
  }
  expect(errors, "console errors, page errors, or hydration failures").toEqual([]);
});
