import { describe, expect, it } from "vitest";

import fixtureDefinitions from "../../evals/live/fixtures/qualification-fixtures.json";
import { SCHEMA_VERSION, sourceExtractionSchema } from "../domain/schema";
import {
  allGatesPassed,
  estimateQualificationCostUsd,
  evaluateFixtureExtraction,
  parseLiveQualificationFixtures,
} from "./live-qualification";

const fixtures = parseLiveQualificationFixtures(fixtureDefinitions);
const vagueFixture = fixtures.find(
  (fixture) => fixture.id === "vague-payment-message",
);

if (!vagueFixture) {
  throw new Error("The vague-payment qualification fixture is missing.");
}

const validVagueExtraction = sourceExtractionSchema.parse({
  sourceId: vagueFixture.source.id,
  providerMode: "live",
  model: "gpt-5.6",
  promptVersion: "vehicle-quote-evidence-v2",
  schemaVersion: SCHEMA_VERSION,
  claims: [
    {
      id: "claim-live-vague-payment-01",
      sourceId: vagueFixture.source.id,
      field: "vehicle_reference",
      label: "Reference",
      value: "LIVE-VAGUE-002",
      polarity: "neutral",
      arithmeticRole: "informational",
      locator: { label: "Dealer message" },
      excerpt: "Reference: LIVE-VAGUE-002",
      confidence: 1,
      unresolved: false,
    },
    {
      id: "claim-live-vague-payment-02",
      sourceId: vagueFixture.source.id,
      field: "monthly_payment",
      label: "Possible monthly payment",
      value: "$625",
      amountCents: 62_500,
      polarity: "neutral",
      arithmeticRole: "informational",
      locator: { label: "Dealer message" },
      excerpt:
        "We can probably get you near $625 per month with a $2,000 down payment if approved.",
      confidence: 1,
      condition: "if approved",
      unresolved: true,
    },
    {
      id: "claim-live-vague-payment-03",
      sourceId: vagueFixture.source.id,
      field: "down_payment",
      label: "Possible down payment",
      value: "$2,000",
      amountCents: 200_000,
      polarity: "neutral",
      arithmeticRole: "informational",
      locator: { label: "Dealer message" },
      excerpt:
        "We can probably get you near $625 per month with a $2,000 down payment if approved.",
      confidence: 1,
      condition: "if approved",
      unresolved: true,
    },
  ],
  clarificationPoints: [
    "What APR and number of payments support the illustration?",
  ],
});

describe("live qualification evaluation", () => {
  it("loads the fixed five-case plan with the multimodal hero first", () => {
    expect(fixtures).toHaveLength(5);
    expect(fixtures[0]).toMatchObject({
      id: "hero-composite",
      pageCount: 3,
      source: { kind: "pdf", synthetic: true },
    });
  });

  it("accepts supported conditional payment evidence", () => {
    const gates = evaluateFixtureExtraction(vagueFixture, validVagueExtraction);
    expect(allGatesPassed(gates)).toBe(true);
  });

  it("does not let unresolved replace an explicit source condition", () => {
    const extraction = structuredClone(validVagueExtraction);
    const payment = extraction.claims.find(
      (claim) => claim.field === "monthly_payment",
    );
    if (!payment) throw new Error("The payment claim is missing.");
    delete payment.condition;

    const gates = evaluateFixtureExtraction(vagueFixture, extraction);
    expect(gates.find((gate) => gate.id === "expected-claims")).toMatchObject({
      passed: false,
    });
  });

  it("rejects an explicitly missing APR asserted as a claim", () => {
    const extraction = sourceExtractionSchema.parse({
      ...validVagueExtraction,
      claims: [
        ...validVagueExtraction.claims,
        {
          id: "claim-live-vague-payment-04",
          sourceId: vagueFixture.source.id,
          field: "apr",
          label: "APR",
          value: "Not stated",
          polarity: "neutral",
          arithmeticRole: "informational",
          locator: { label: "Dealer message" },
          excerpt:
            "I do not have the APR, number of payments, fees, or a written out-the-door total yet.",
          confidence: 1,
          unresolved: true,
        },
      ],
    });
    const gates = evaluateFixtureExtraction(vagueFixture, extraction);
    expect(
      gates.find((gate) => gate.id === "unsupported-claims"),
    ).toMatchObject({ passed: false });
  });

  it("uses the dated input, cache-write, cached-input, and output rates", () => {
    expect(
      estimateQualificationCostUsd({
        inputTokens: 1_000,
        cachedInputTokens: 100,
        cacheWriteTokens: 100,
        outputTokens: 500,
        reasoningTokens: 50,
        totalTokens: 1_500,
      }),
    ).toBe(0.019675);
  });
});
