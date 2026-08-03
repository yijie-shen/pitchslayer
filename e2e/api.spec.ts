import { expect, test } from "@playwright/test";
import { sampleBrief } from "./helpers";

test("verdict API creates a new anonymous run while keeping mock output deterministic", async ({ request }) => {
  const first = await request.post("/api/verdict", { data: sampleBrief });
  const second = await request.post("/api/verdict", { data: sampleBrief });

  expect(first.ok()).toBe(true);
  expect(second.ok()).toBe(true);

  const firstBody = await first.json();
  const secondBody = await second.json();
  expect(firstBody.provenance).toEqual({
    generationMode: "mock",
    evidenceMode: "cached-demo",
    degraded: false,
  });
  expect(firstBody.runId).toMatch(/^[\w-]{8,64}$/);
  expect(secondBody.runId).toMatch(/^[\w-]{8,64}$/);
  expect(firstBody.runId).not.toBe(secondBody.runId);
  const { runId: firstRunId, sessionToken: firstSessionToken, ...firstVerdict } = firstBody;
  const { runId: secondRunId, sessionToken: secondSessionToken, ...secondVerdict } = secondBody;
  expect(firstRunId).toBeTruthy();
  expect(secondRunId).toBeTruthy();
  expect(firstSessionToken).toMatch(/^[\w-]+\.[\w-]+$/);
  expect(secondSessionToken).toMatch(/^[\w-]+\.[\w-]+$/);
  expect(firstSessionToken).not.toBe(secondSessionToken);
  expect(firstVerdict).toEqual(secondVerdict);
});

test("combat API opens with the deterministic first question", async ({ request }) => {
  const response = await request.post("/api/combat", {
    data: { ...sampleBrief, history: [] },
  });

  expect(response.ok()).toBe(true);
  const body = await response.json();
  expect(body).toMatchObject({
    provenance: {
      generationMode: "mock",
      evidenceMode: "cached-demo",
      degraded: false,
    },
    done: false,
    next: { agent: "Marcus VC" },
  });
});

test("APIs reject a missing idea", async ({ request }) => {
  const [verdict, combat] = await Promise.all([
    request.post("/api/verdict", { data: {} }),
    request.post("/api/combat", { data: {} }),
  ]);

  expect(verdict.status()).toBe(400);
  expect(combat.status()).toBe(400);
  await expect(verdict.json()).resolves.toMatchObject({
    code: "INVALID_REQUEST",
    field: "idea",
    retryable: false,
  });
  await expect(combat.json()).resolves.toMatchObject({
    code: "INVALID_REQUEST",
    field: "idea",
    retryable: false,
  });
});
