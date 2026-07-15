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
          items: { additionalProperties: boolean; required: string[] };
        };
      };
    };

    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(["claims", "clarificationPoints"]);
    expect(schema.properties.claims.items.additionalProperties).toBe(false);
    expect(schema.properties.claims.items.required).toContain("amountCents");
    expect(schema.properties.claims.items.required).toContain("condition");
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
