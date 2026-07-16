import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { buildCanonicalDemo } from "../src/fixtures/canonical-demo";

async function expectNoSeriousAccessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations
      .filter((violation) =>
        ["critical", "serious"].includes(violation.impact ?? ""),
      )
      .map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        targets: violation.nodes.map((node) => node.target),
      })),
  ).toEqual([]);
}

test("a clarification response becomes an evidence-linked revised trail", async ({
  page,
}) => {
  const demo = await buildCanonicalDemo();
  const liveRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/live-")) {
      liveRequests.push(request.url());
    }
  });

  await page.goto("/");
  for (const asset of [
    "/submission/01-landing.png",
    "/submission/02-initial-trail.png",
    "/submission/03-source-evidence.png",
    "/submission/04-revised-trail.png",
    "/submission/05-evaluation.png",
    "/submission/06-mobile-sample.png",
    "/submission/07-mobile-evaluation.png",
  ]) {
    const response = await page.request.get(new URL(asset, page.url()).href);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/png");
  }
  const evaluationReportResponse = await page.request.get(
    new URL("/evaluation-results.json", page.url()).href,
  );
  expect(evaluationReportResponse.ok()).toBe(true);
  expect(await evaluationReportResponse.json()).toMatchObject({
    fixtureCount: 20,
    liveCalls: 0,
  });
  const submissionManifestResponse = await page.request.get(
    new URL("/submission/manifest.json", page.url()).href,
  );
  expect(submissionManifestResponse.ok()).toBe(true);
  expect(await submissionManifestResponse.json()).toMatchObject({
    captureVersion: "submission-gallery-v1",
    syntheticOnly: true,
    liveRouteRequests: 0,
  });
  await expectNoSeriousAccessibilityViolations(page);
  await page.getByRole("button", { name: "Open the Ridgeway sample" }).click();

  const result = page.getByRole("region", {
    name: "Current trail result",
  });
  await expect(result.getByLabel("Evidence Coverage")).toContainText("82%");
  await expect(result.getByLabel("Unexplained amount")).toContainText("$2,220");
  await expect(result.getByLabel("Unresolved conditions")).toContainText("3");

  await page
    .getByRole("button", { name: "Copy clarification request" })
    .click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect(
    page.evaluate(() => navigator.clipboard.readText()),
  ).resolves.toContain("$2,220 difference");
  await expect(page.getByLabel("Clarification draft")).toHaveAttribute(
    "tabindex",
    "0",
  );

  await page
    .getByRole("button", { name: "Add fictional dealer response" })
    .click();

  await expect(page.getByRole("status")).toContainText("Adding response");
  await expect(page.getByRole("status")).toContainText("Trail recalculated");
  await expect(
    page.getByRole("button", { name: /ridgeway-written-response\.txt/i }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(result.getByLabel("Evidence Coverage")).toContainText("93%");
  await expect(result.getByLabel("Unexplained amount")).toContainText("$0");
  await expect(result.getByLabel("Unresolved conditions")).toContainText("2");
  await expect(result).toContainText("Review required");

  const revision = page.getByRole("region", { name: "Revision 2 changes" });
  await expect(
    revision.getByRole("group", { name: "Resolved findings", exact: true }),
  ).toContainText("$2,220 is not itemized");
  await expect(
    revision.getByRole("group", { name: "New findings", exact: true }),
  ).toContainText("$2,220 Ridgeway Vehicle Service Contract is now itemized");
  await expect(
    revision.getByRole("group", { name: "Changed findings", exact: true }),
  ).toContainText("$599 payment changed to $629");
  await expect(
    revision.getByRole("group", {
      name: "Still unresolved findings",
      exact: true,
    }),
  ).toContainText("APR is missing");

  await revision
    .getByRole("group", { name: "Resolved findings", exact: true })
    .getByRole("button", { name: "Payment term is missing" })
    .click();
  await expect(
    page.getByText("Absent after checking all 3 supplied sources."),
  ).toBeVisible();

  await revision
    .getByRole("group", { name: "New findings", exact: true })
    .getByRole("button", {
      name: "Vehicle service contract optionality is missing",
    })
    .click();
  await expect(page.getByLabel("Source preview")).toContainText(
    "Ridgeway Vehicle Service Contract",
  );
  await expect(
    page.getByText("Absent after checking all 4 supplied sources."),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Copy clarification request" })
    .click();
  const revisedDraft = await page.evaluate(() =>
    navigator.clipboard.readText(),
  );
  expect(revisedDraft).toContain("APR");
  expect(revisedDraft).toMatch(/vehicle service contract/i);
  expect(revisedDraft).not.toContain("$0 difference");
  expect(liveRequests).toEqual([]);

  const evaluationToggle = page.getByRole("button", {
    name: "Evaluation · 20 fixtures",
  });
  await evaluationToggle.click();
  const evaluation = page.locator("#evaluation-drawer");
  const closeEvaluation = evaluation.getByRole("button", {
    name: "Close evaluation",
  });
  const reportLink = evaluation.getByRole("link", {
    name: "Open machine-readable results",
  });
  await expect(closeEvaluation).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(reportLink).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(closeEvaluation).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(evaluation).toBeHidden();
  await expect(evaluationToggle).toBeFocused();

  await evaluationToggle.click();
  await expect(evaluation).toContainText("20 synthetic fixtures");
  await expect(evaluation).toContainText("99.7%");
  await expect(evaluation).toContainText("97.44%");
  await expect(evaluation).toContainText("mock-misses-apr");
  await expect(evaluation).toContainText("Recorded GPT-5.6 hero passed");
  if (demo.evaluation.recordedLiveQualification.v3CorrectionCheck) {
    await expect(evaluation).toContainText("v3 correction verified");
    await expect(evaluation).toContainText("the broader suite was not resumed");
  } else {
    await expect(evaluation).not.toContainText("v3 correction verified");
  }
  await evaluation.getByText("Inspect recorded hero proof").click();
  await expect(evaluation).toContainText("17 source-linked claims");
  await expect(evaluation).toContainText("$2,220 unexplained");
  await expect(reportLink).toHaveAttribute("href", "/evaluation-results.json");

  await evaluation
    .getByRole("button", { name: "Run offline malformed-file state" })
    .click();
  await expect(evaluation.getByRole("alert")).toContainText(
    "Malformed synthetic file rejected",
  );
  await expect(evaluation.getByRole("alert")).toContainText(
    "stopped before transport",
  );
  await evaluation
    .getByRole("button", { name: "Run offline refusal state" })
    .click();
  await expect(evaluation.getByRole("alert")).toContainText(
    "No partial output or finding was accepted",
  );
  expect(liveRequests).toEqual([]);
  await expectNoSeriousAccessibilityViolations(page);
  await closeEvaluation.click();
  await expect(evaluationToggle).toBeFocused();

  await page.getByRole("button", { name: "TermsTrail" }).click();
  await page.getByRole("button", { name: "Open the Ridgeway sample" }).click();
  await expect(result.getByLabel("Evidence Coverage")).toContainText("82%");
  await expect(
    page.getByRole("button", { name: "Add fictional dealer response" }),
  ).toBeVisible();
});

test("the private synthetic lab accepts a mixed fictional trail and projects evidence", async ({
  page,
}) => {
  const demo = await buildCanonicalDemo();
  const submittedBodies: string[] = [];
  await page.route("**/api/live-trail", async (route) => {
    submittedBodies.push(route.request().postData() ?? "");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        trailId: "private-synthetic-lab",
        sources: demo.response.sources,
        sourceRuns: demo.response.sources.map((source, index) => ({
          sourceId: source.id,
          cacheHit: index < 2,
          liveCallMade: index >= 2,
          estimatedCostUsd: index >= 2 ? 0.01 : 0,
        })),
        snapshot: demo.response.snapshot,
        clarificationDraft: demo.response.clarificationDraft,
        previousSnapshot: demo.snapshot,
        revision: demo.response.revision,
        budget: {
          callsMade: 2,
          maxCalls: 4,
          estimatedSpentUsd: 0.02,
        },
      }),
    });
  });

  await page.goto("/synthetic-lab");
  await expectNoSeriousAccessibilityViolations(page);
  await expect(
    page.getByRole("heading", {
      name: "Test the trail with fictional documents.",
    }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Add synthetic source" }).click();
  await expect(page.getByLabel("Synthetic trail sources")).toContainText(
    "fictional-message-1.txt",
  );

  await page.getByLabel("Source type").selectOption("image");
  await page
    .getByLabel("JPEG or PNG screenshot", { exact: true })
    .setInputFiles({
      name: "fictional-quote.png",
      mimeType: "image/png",
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });
  await page.getByRole("button", { name: "Add synthetic source" }).click();

  await page.getByLabel("Source type").selectOption("response");
  await page
    .getByLabel("Fictional text")
    .fill(
      "SYNTHETIC DEMONSTRATION — NOT A REAL OFFER\nThe fictional dealer supplied a revised written response.",
    );
  await page.getByRole("button", { name: "Add synthetic source" }).click();
  await expect(page.getByText("3/4 sources")).toBeVisible();

  await page.getByRole("checkbox").check();
  await page
    .getByLabel(/Type I_CONFIRM_SYNTHETIC_ONLY/)
    .fill("I_CONFIRM_SYNTHETIC_ONLY");
  await page.getByRole("button", { name: "Analyze synthetic trail" }).click();

  const result = page.getByRole("region", {
    name: "Evidence-linked trail result",
  });
  await expect(result).toContainText("93%");
  await expect(result).toContainText("$34,710");
  await expect(result).toContainText("Review required");
  await expect(result).toContainText("Revision groups");
  await expect(result).toContainText("Never-sent clarification");
  await expect(result).toContainText("ridgeway-written-response.txt ·");
  await expect(result).toContainText(
    "Checked sources: ridgeway-advertisement.png",
  );
  await result
    .getByRole("button", { name: "Copy clarification request" })
    .click();
  await expect(result.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect(
    page.evaluate(() => navigator.clipboard.readText()),
  ).resolves.toContain("APR");

  expect(submittedBodies).toHaveLength(1);
  expect(submittedBodies[0]).toContain('"kind":"text"');
  expect(submittedBodies[0]).toContain('"kind":"image"');
  expect(submittedBodies[0]).toContain('"kind":"response"');
  await expectNoSeriousAccessibilityViolations(page);
});
