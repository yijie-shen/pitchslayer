import { expect, test, type Page } from "@playwright/test";
import { expectDeterministicOpeningQuestion, seedLegacyCompletedArenaContext } from "./helpers";

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({}, testInfo) => {
  testInfo.setTimeout(60_000);
});

async function enterDefenseFromSample(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Load sample" }).click();
  await page.getByRole("button", { name: "Run verdict" }).click();
  await expect(page.getByText("TEST", { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Enter defense room" }).click();
  await expectDeterministicOpeningQuestion(page, 20_000);
}

async function completeDefense(page: Page): Promise<void> {
  for (let round = 1; round <= 6; round += 1) {
    await page
      .getByLabel("Your answer")
      .fill(`Round ${round}: twelve interviews and a measured pilot support this defense.`);
    await page.getByRole("button", { name: "Score Answer" }).click();
    if (round < 6) {
      await expect(page.getByText(`Q${round + 1}/6`, { exact: true })).toBeVisible();
    }
  }
  await expect(page.getByRole("button", { name: "Share card" })).toBeVisible();
}

test("refresh restores the intake draft without clearing it during hydration", async ({ page }) => {
  const draft = {
    idea: "A visa deadline tracker for international students",
    targetUser: "F-1 students planning international travel",
  };

  await page.goto("/");
  await page.getByLabel("Your startup idea").fill(draft.idea);
  await page.getByLabel("Target user").fill(draft.targetUser);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(sessionStorage.getItem("ps_intake_draft") ?? "null")),
    )
    .toMatchObject(draft);

  await page.reload();

  await expect(page.getByLabel("Your startup idea")).toHaveValue(draft.idea);
  await expect(page.getByLabel("Target user")).toHaveValue(draft.targetUser);
});

test("refresh restores the verdict without requesting a second verdict", async ({ page }) => {
  let verdictRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/verdict") verdictRequests += 1;
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Load sample" }).click();
  await page.getByRole("button", { name: "Run verdict" }).click();
  await expect(page.getByText("TEST", { exact: true })).toBeVisible({ timeout: 20_000 });
  expect(verdictRequests).toBe(1);

  await page.reload();

  await expect(page.getByText("TEST", { exact: true })).toBeVisible();
  await expect(page.getByText("Visa-aware travel planner for international students")).toBeVisible();
  await page.waitForTimeout(300);
  expect(verdictRequests).toBe(1);
});

test("refresh restores the active defense without reopening the panel", async ({ page }) => {
  let combatRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/combat") combatRequests += 1;
  });

  await enterDefenseFromSample(page);

  await page
    .getByLabel("Your answer")
    .fill("Twelve interviews identified visa timing as the urgent switching trigger.");
  await page.getByRole("button", { name: "Score Answer" }).click();
  await expect(page.getByText("Q2/6", { exact: true })).toBeVisible();

  const scoreBeforeRefresh = await page
    .getByRole("meter", { name: "Current panel score" })
    .getAttribute("aria-valuenow");
  const secondRoundDraft = "My second-round draft should survive a refresh.";
  await page.getByLabel("Your answer").fill(secondRoundDraft);
  expect(combatRequests).toBe(2);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const stored = JSON.parse(window.sessionStorage.getItem("ps_ctx") ?? "null");
        return {
          historyLength: stored?.combat?.history?.length,
          answer: stored?.combat?.answer,
        };
      }),
    )
    .toEqual({ historyLength: 1, answer: secondRoundDraft });
  await page.reload();

  await expect(page.getByText("Q2/6", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Your answer")).toHaveValue(secondRoundDraft);
  await expect(page.getByText(/Twelve interviews identified visa timing/)).toBeVisible();
  await expect(page.getByRole("meter", { name: "Current panel score" })).toHaveAttribute(
    "aria-valuenow",
    scoreBeforeRefresh ?? "",
  );
  await page.waitForTimeout(300);
  expect(combatRequests).toBe(2);
});

test("a completed signed report survives refresh without another combat request", async ({ page }) => {
  let combatRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/combat") combatRequests += 1;
  });

  await enterDefenseFromSample(page);
  await completeDefense(page);
  const finalScore = await page
    .getByRole("meter", { name: "Final rehearsal score" })
    .getAttribute("aria-valuenow");
  expect(combatRequests).toBe(7);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(sessionStorage.getItem("ps_ctx") ?? "null")?.combat?.done),
    )
    .toBe(true);

  await page.reload();

  await expect(page.getByRole("meter", { name: "Final rehearsal score" })).toHaveAttribute(
    "aria-valuenow",
    finalScore ?? "",
  );
  await expect(page.getByRole("button", { name: "Share card" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(combatRequests).toBe(7);
});

test("a completed v1 browser snapshot preserves its historical score and upgrades to v2", async ({
  page,
}) => {
  await seedLegacyCompletedArenaContext(page);
  await page.goto("/arena");
  await expect(page.getByRole("meter", { name: "Final rehearsal score" })).toHaveAttribute(
    "aria-valuenow",
    "46",
  );
  await expect
    .poll(() =>
      page.evaluate(() => {
        const combat = JSON.parse(sessionStorage.getItem("ps_ctx") ?? "null")?.combat;
        return {
          version: combat?.version,
          model: combat?.scoreModel,
          path: combat?.scorePath,
        };
      }),
    )
    .toEqual({
      version: 2,
      model: "weighted-v2",
      path: [46, 46, 46, 46, 46, 46, 46],
    });
});

test("a temporary verification failure preserves the signed defense and draft for retry", async ({
  page,
}) => {
  await enterDefenseFromSample(page);
  await page.getByLabel("Your answer").fill("Twelve interviews identified a switching trigger.");
  await page.getByRole("button", { name: "Score Answer" }).click();
  await expect(page.getByText("Q2/6", { exact: true })).toBeVisible();
  const draft = "This signed draft must survive a temporary verification outage.";
  await page.getByLabel("Your answer").fill(draft);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(sessionStorage.getItem("ps_ctx") ?? "null")?.combat?.answer),
    )
    .toBe(draft);

  let verificationAttempts = 0;
  await page.route("**/api/session", async (route) => {
    verificationAttempts += 1;
    if (verificationAttempts === 1) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          code: "NETWORK_ERROR",
          message: "Session verification is temporarily unavailable.",
          retryable: true,
        }),
      });
      return;
    }
    await route.continue();
  });

  await page.reload();

  await expect(
    page.getByRole("alert").filter({ hasText: "The saved defense could not be restored." }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const combat = JSON.parse(sessionStorage.getItem("ps_ctx") ?? "null")?.combat;
        return { answer: combat?.answer, historyLength: combat?.history?.length };
      }),
    )
    .toEqual({ answer: draft, historyLength: 1 });

  await page.getByRole("button", { name: "Retry restoration" }).click();
  await expect(page.getByText("Q2/6", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Your answer")).toHaveValue(draft);
  expect(verificationAttempts).toBe(2);
});

test("a tampered combat snapshot cannot forge a completed report", async ({ page }) => {
  await enterDefenseFromSample(page);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const stored = JSON.parse(sessionStorage.getItem("ps_ctx") ?? "null");
        return typeof stored?.combat?.sessionToken === "string";
      }),
    )
    .toBe(true);

  await page.evaluate(() => {
    const stored = JSON.parse(sessionStorage.getItem("ps_ctx") ?? "null");
    sessionStorage.setItem(
      "ps_ctx",
      JSON.stringify({
        ...stored,
        combat: {
          ...stored.combat,
          score: 100,
          pending: null,
          done: true,
        },
      }),
    );
  });

  await page.reload();

  await expectDeterministicOpeningQuestion(page, 20_000);
  await expect(page.getByText("Final rehearsal score", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("meter", { name: "Current panel score" })).not.toHaveAttribute(
    "aria-valuenow",
    "100",
  );
  await expect
    .poll(() =>
      page.evaluate(() => {
        const stored = JSON.parse(sessionStorage.getItem("ps_ctx") ?? "null");
        return stored?.combat?.done;
      }),
    )
    .toBe(false);
});

test("scoring locks the answer and a failed request restores answer focus", async ({ page }) => {
  await enterDefenseFromSample(page);
  await page.route("**/api/combat", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        code: "NETWORK_ERROR",
        message: "The scoring service is unavailable.",
        retryable: true,
      }),
    });
  });

  const answer = page.getByLabel("Your answer");
  const submittedAnswer = "Twelve interviews prove visa timing drives the switch.";
  await answer.fill(submittedAnswer);
  await page.getByRole("button", { name: "Score Answer" }).click();

  await expect(answer).toBeDisabled();
  await expect(page.getByRole("button", { name: "Scoring" })).toBeDisabled();
  await expect(
    page.getByRole("alert").filter({ hasText: "The scoring service is unavailable." }),
  ).toBeVisible();
  await expect(answer).toBeEnabled();
  await expect(answer).toHaveValue(submittedAnswer);
  await expect(answer).toBeFocused();
});

test("critique feedback sends once and remains noted after refresh", async ({ page }) => {
  let feedbackRequests = 0;
  await page.route("**/api/feedback", async (route) => {
    feedbackRequests += 1;
    await new Promise((resolve) => setTimeout(resolve, 120));
    await route.continue();
  });
  await enterDefenseFromSample(page);
  await page.getByLabel("Your answer").fill("Twelve interviews identified a switching trigger.");
  await page.getByRole("button", { name: "Score Answer" }).click();
  await expect(page.getByRole("button", { name: "Critique was fair" })).toBeVisible();

  await page.getByRole("button", { name: "Critique was fair" }).dblclick();

  await expect(page.getByText("Noted.", { exact: true })).toBeVisible();
  expect(feedbackRequests).toBe(1);
  await page.reload();
  await expect(page.getByText("Noted.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Critique was fair" })).toHaveCount(0);
  expect(feedbackRequests).toBe(1);
});

test("New idea clears the defense snapshot before returning to intake", async ({ page }) => {
  await enterDefenseFromSample(page);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(JSON.parse(sessionStorage.getItem("ps_ctx") ?? "null")?.combat)),
    )
    .toBe(true);

  await page.getByRole("link", { name: "New idea" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("ps_ctx"))).toBeNull();
  await page.goBack();
  await expect(
    page.getByRole("heading", { level: 1, name: "Validate an idea before entering defense." }),
  ).toBeVisible();
});
