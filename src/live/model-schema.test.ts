import { describe, expect, it } from "vitest";

import {
  LIVE_MODEL_EXTRACTION_JSON_SCHEMA,
  liveModelExtractionSchema,
  materializeLiveExtraction,
} from "./model-schema";

const payload = {
  claims: [
    {
      field: "selling_price" as const,
      label: "Selling price",
      value: "$12,345",
      amountCents: 1_234_500,
      polarity: "charge" as const,
      arithmeticRole: "component_charge" as const,
      locator: { label: "Pasted text", page: null },
      excerpt: "Price: $12,345",
      confidence: 0.98,
      condition: null,
      unresolved: false,
    },
  ],
  clarificationPoints: [],
};

describe("live Structured Outputs schema", () => {
  it("uses required nullable fields in a strict JSON Schema", () => {
    const schema = LIVE_MODEL_EXTRACTION_JSON_SCHEMA as {
      additionalProperties: boolean;
      required: string[];
      properties: {
        claims: {
          items: {
            anyOf: Array<{
              additionalProperties: boolean;
              required: string[];
              properties: {
                arithmeticRole: { enum: string[] };
                field: { enum: string[] };
                value: { pattern?: string; anyOf?: unknown[] };
                amountCents: { type: string };
              };
            }>;
          };
        };
      };
    };

    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(["claims", "clarificationPoints"]);
    expect(schema.properties.claims.items.anyOf).toHaveLength(7);
    for (const variant of schema.properties.claims.items.anyOf) {
      expect(variant.additionalProperties).toBe(false);
      expect(variant.required).toContain("amountCents");
      expect(variant.required).toContain("condition");
      expect(variant.properties.arithmeticRole.enum).toHaveLength(1);
    }
    expect(
      schema.properties.claims.items.anyOf.filter(
        (variant) => variant.properties.amountCents.type === "integer",
      ),
    ).toHaveLength(5);
    for (const variant of schema.properties.claims.items.anyOf.filter(
      (candidate) => candidate.properties.amountCents.type === "null",
    )) {
      expect(variant.properties.field.enum).not.toContain("monthly_payment");
      expect(variant.properties.field.enum).not.toContain("down_payment");
    }
  });

  it("requires arithmetic claims to provide a currency string and cents", () => {
    expect(() =>
      liveModelExtractionSchema.parse({
        ...payload,
        claims: [{ ...payload.claims[0], amountCents: null }],
      }),
    ).toThrow();
    expect(() =>
      liveModelExtractionSchema.parse({
        ...payload,
        claims: [{ ...payload.claims[0], value: 12_345 }],
      }),
    ).toThrow();
  });

  it("requires cents for monetary fields even when they are informational", () => {
    const conditionalPayment = {
      ...payload.claims[0],
      field: "monthly_payment",
      value: "$625",
      amountCents: null,
      polarity: "neutral",
      arithmeticRole: "informational",
      condition: "if approved",
      unresolved: true,
    };

    expect(() =>
      liveModelExtractionSchema.parse({
        ...payload,
        claims: [conditionalPayment],
      }),
    ).toThrow();
    expect(() =>
      liveModelExtractionSchema.parse({
        ...payload,
        claims: [{ ...conditionalPayment, amountCents: 62_500 }],
      }),
    ).not.toThrow();
  });

  it("materializes source-neutral model output into the canonical schema", () => {
    const extraction = materializeLiveExtraction(
      liveModelExtractionSchema.parse(payload),
      "source-live-text",
      "gpt-5.6-sol",
    );

    expect(extraction).toMatchObject({
      sourceId: "source-live-text",
      providerMode: "live",
      model: "gpt-5.6-sol",
      claims: [
        {
          id: "claim-live-text-live-01",
          sourceId: "source-live-text",
          amountCents: 1_234_500,
        },
      ],
    });
    expect(extraction.claims[0].condition).toBeUndefined();
  });

  it("rejects model cents that contradict the currency text", () => {
    expect(() =>
      materializeLiveExtraction(
        { ...payload, claims: [{ ...payload.claims[0], amountCents: 1 }] },
        "source-live-text",
        "gpt-5.6-sol",
      ),
    ).toThrow();
  });
});
