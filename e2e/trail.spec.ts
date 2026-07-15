import { expect, test } from "@playwright/test";

test("a clarification response becomes an evidence-linked revised trail", async ({
  page,
}) => {
  const liveRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/live-extract")) {
      liveRequests.push(request.url());
    }
  });

  await page.goto("/");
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

  await page
    .getByRole("button", { name: "Add fictional dealer response" })
    .click();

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
  ).toContainText("$2,220 service contract is now itemized");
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
  expect(revisedDraft).toContain("vehicle service contract");
  expect(revisedDraft).not.toContain("$0 difference");
  expect(liveRequests).toEqual([]);

  await page.getByRole("button", { name: "TermsTrail" }).click();
  await page.getByRole("button", { name: "Open the Ridgeway sample" }).click();
  await expect(result.getByLabel("Evidence Coverage")).toContainText("82%");
  await expect(
    page.getByRole("button", { name: "Add fictional dealer response" }),
  ).toBeVisible();
});
