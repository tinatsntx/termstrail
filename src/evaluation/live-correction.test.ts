import { describe, expect, it } from "vitest";

import fixtureDefinitions from "../../evals/live/fixtures/qualification-fixtures.json";
import {
  LIVE_CORRECTION_ID,
  allCorrectionGatesPassed,
  evaluateVaguePaymentCorrection,
  liveCorrectionResultSchema,
} from "./live-correction";
import { assertLiveCorrectionAuthorizationPin } from "./live-correction-contract";
import { parseLiveQualificationFixtures } from "./live-qualification";

const vagueFixture = parseLiveQualificationFixtures(fixtureDefinitions).find(
  (fixture) => fixture.id === "vague-payment-message",
)!;

const extraction = {
  sourceId: "source-live-vague-payment",
  providerMode: "live" as const,
  model: "gpt-5.6-sol",
  promptVersion: "vehicle-quote-evidence-v3",
  schemaVersion: "vehicle-quote-evidence-schema-v3",
  claims: [
    {
      id: "claim-live-vague-reference",
      sourceId: "source-live-vague-payment",
      field: "vehicle_reference" as const,
      label: "Reference",
      value: "LIVE-VAGUE-002",
      polarity: "neutral" as const,
      arithmeticRole: "informational" as const,
      locator: { label: "Dealer message, line 2" },
      excerpt: "Reference: LIVE-VAGUE-002",
      confidence: 1,
      unresolved: false,
    },
    {
      id: "claim-live-vague-payment",
      sourceId: "source-live-vague-payment",
      field: "monthly_payment" as const,
      label: "Monthly payment",
      value: "$625",
      amountCents: 62_500,
      polarity: "neutral" as const,
      arithmeticRole: "informational" as const,
      locator: { label: "Dealer message, line 3" },
      excerpt:
        "We can probably get you near $625 per month with a $2,000 down payment if approved.",
      confidence: 0.92,
      condition: "if approved",
      unresolved: true,
    },
    {
      id: "claim-live-vague-down-payment",
      sourceId: "source-live-vague-payment",
      field: "down_payment" as const,
      label: "Down payment",
      value: "$2,000",
      amountCents: 200_000,
      polarity: "neutral" as const,
      arithmeticRole: "informational" as const,
      locator: { label: "Dealer message, line 3" },
      excerpt:
        "We can probably get you near $625 per month with a $2,000 down payment if approved.",
      confidence: 0.92,
      condition: "if approved",
      unresolved: true,
    },
  ],
  clarificationPoints: ["APR and number of payments are not stated."],
};

describe("one-call v3 correction evidence", () => {
  it("requires exact cents and conditions for both supported monetary claims", () => {
    const passing = evaluateVaguePaymentCorrection(vagueFixture, extraction);
    expect(allCorrectionGatesPassed(passing)).toBe(true);

    const missingCents = structuredClone(extraction);
    delete missingCents.claims[1]!.amountCents;
    const failing = evaluateVaguePaymentCorrection(vagueFixture, missingCents);
    expect(allCorrectionGatesPassed(failing)).toBe(false);
    expect(failing).toContainEqual(
      expect.objectContaining({
        id: "v3-monetary-normalization",
        passed: false,
      }),
    );
  });

  it("accepts only a complete, response-id-free passed record", () => {
    const record = {
      recordVersion: "1",
      correctionId: LIVE_CORRECTION_ID,
      status: "passed",
      startedAtUtc: "2026-07-15T23:00:00.000Z",
      completedAtUtc: "2026-07-15T23:00:01.000Z",
      baseSummarySha256: "a".repeat(64),
      sourceSha256: "b".repeat(64),
      requestContractSha256: "c".repeat(64),
      requestBuilderOrderSha256: "d".repeat(64),
      requestCanonicalSha256: "e".repeat(64),
      codeFingerprintSha256: "f".repeat(64),
      lockSha256: "1".repeat(64),
      runLogEvidenceSha256: "2".repeat(64),
      requestedModel: "gpt-5.6",
      returnedModel: "gpt-5.6-sol",
      promptVersion: "vehicle-quote-evidence-v3",
      liveSchemaVersion: "vehicle-quote-evidence-schema-v3",
      constraints: {
        maximumApiRequests: 1,
        maximumUsd: 0.1,
        maxOutputTokens: 512,
        store: false,
        reasoningEffort: "low",
        retries: 0,
        tools: 0,
        syntheticOnly: true,
        reviewedContractSha256Pinned: true,
      },
      routeInvocations: 1,
      apiRequests: 1,
      liveCallMade: true,
      cacheHit: false,
      usage: {
        inputTokens: 100,
        cachedInputTokens: 0,
        cacheWriteTokens: 100,
        outputTokens: 100,
        reasoningTokens: 0,
        totalTokens: 200,
      },
      estimatedCostUsd: 0.01,
      gates: evaluateVaguePaymentCorrection(vagueFixture, extraction),
      extraction,
    };

    expect(liveCorrectionResultSchema.parse(record).status).toBe("passed");
    expect(
      liveCorrectionResultSchema.safeParse({
        ...record,
        responseId: "must-not-be-recorded",
      }).success,
    ).toBe(false);
    expect(
      liveCorrectionResultSchema.safeParse({
        ...record,
        apiRequests: 0,
      }).success,
    ).toBe(false);
    expect(
      liveCorrectionResultSchema.safeParse({
        ...record,
        requestContractSha256: "not-a-sha256",
      }).success,
    ).toBe(false);
  });

  it("requires execution approval to pin the reviewed contract digest", () => {
    const digest = "a".repeat(64);
    expect(() =>
      assertLiveCorrectionAuthorizationPin(digest, digest),
    ).not.toThrow();
    expect(() =>
      assertLiveCorrectionAuthorizationPin(digest, "b".repeat(64)),
    ).toThrow(/exactly match the reviewed dry-run contract SHA-256/);
    expect(() =>
      assertLiveCorrectionAuthorizationPin(digest, undefined),
    ).toThrow(/exactly match the reviewed dry-run contract SHA-256/);
  });
});
