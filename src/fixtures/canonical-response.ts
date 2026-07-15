import {
  PROMPT_VERSION,
  SCHEMA_VERSION,
  sourceDocumentSchema,
  sourceExtractionSchema,
  type SourceDocument,
  type SourceExtraction,
} from "../domain/schema";

const DISCLAIMER = "SYNTHETIC DEMONSTRATION — NOT A REAL OFFER";

export const canonicalResponseSource: SourceDocument =
  sourceDocumentSchema.parse({
    id: "source-demo-response",
    name: "ridgeway-written-response.txt",
    kind: "response",
    mimeType: "text/plain",
    locatorLabel: "Dealer response",
    synthetic: true,
    content: [
      DISCLAIMER,
      "Ridgeway Motors response for DEMO-VEHICLE-001",
      "The $2,220 difference is a Ridgeway Vehicle Service Contract included in the $34,710 out-the-door total but not separately itemized on the worksheet.",
      "The Ridgeway Protection Package is optional and can be removed.",
      "The earlier $599 monthly illustration is revised to $629 per month for 72 monthly payments with $2,500 due at signing.",
    ].join("\n"),
  });

export const canonicalResponseExtraction: SourceExtraction =
  sourceExtractionSchema.parse({
    sourceId: "source-demo-response",
    providerMode: "mock",
    model: "termstrail-mock-v1",
    promptVersion: PROMPT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    claims: [
      {
        id: "claim-response-service-contract",
        sourceId: "source-demo-response",
        field: "service_contract",
        label: "Ridgeway Vehicle Service Contract",
        value: "$2,220",
        amountCents: 222_000,
        polarity: "charge",
        arithmeticRole: "component_charge",
        locator: { label: "Dealer response, line 3" },
        excerpt:
          "The $2,220 difference is a Ridgeway Vehicle Service Contract included in the $34,710 out-the-door total but not separately itemized on the worksheet.",
        confidence: 0.99,
        unresolved: false,
      },
      {
        id: "claim-response-total",
        sourceId: "source-demo-response",
        field: "stated_total",
        label: "Confirmed out-the-door total",
        value: "$34,710",
        amountCents: 3_471_000,
        polarity: "charge",
        arithmeticRole: "stated_total",
        locator: { label: "Dealer response, line 3" },
        excerpt:
          "The $2,220 difference is a Ridgeway Vehicle Service Contract included in the $34,710 out-the-door total but not separately itemized on the worksheet.",
        confidence: 0.99,
        unresolved: false,
      },
      {
        id: "claim-response-protection-optionality",
        sourceId: "source-demo-response",
        field: "product_optionality",
        label: "Ridgeway Protection Package optionality",
        value: "Optional and removable",
        polarity: "neutral",
        arithmeticRole: "informational",
        locator: { label: "Dealer response, line 4" },
        excerpt:
          "The Ridgeway Protection Package is optional and can be removed.",
        confidence: 0.99,
        unresolved: false,
      },
      {
        id: "claim-response-payment",
        sourceId: "source-demo-response",
        field: "monthly_payment",
        label: "Revised monthly payment illustration",
        value: "$629",
        amountCents: 62_900,
        polarity: "neutral",
        arithmeticRole: "informational",
        locator: { label: "Dealer response, line 5" },
        excerpt:
          "The earlier $599 monthly illustration is revised to $629 per month for 72 monthly payments with $2,500 due at signing.",
        confidence: 0.99,
        unresolved: false,
      },
      {
        id: "claim-response-term",
        sourceId: "source-demo-response",
        field: "finance_term",
        label: "Payment term",
        value: "72 monthly payments",
        polarity: "neutral",
        arithmeticRole: "informational",
        locator: { label: "Dealer response, line 5" },
        excerpt:
          "The earlier $599 monthly illustration is revised to $629 per month for 72 monthly payments with $2,500 due at signing.",
        confidence: 0.99,
        unresolved: false,
      },
      {
        id: "claim-response-due",
        sourceId: "source-demo-response",
        field: "due_at_signing",
        label: "Due at signing",
        value: "$2,500",
        amountCents: 250_000,
        polarity: "neutral",
        arithmeticRole: "informational",
        locator: { label: "Dealer response, line 5" },
        excerpt:
          "The earlier $599 monthly illustration is revised to $629 per month for 72 monthly payments with $2,500 due at signing.",
        confidence: 0.99,
        unresolved: false,
      },
    ],
    clarificationPoints: [
      "What APR applies to the revised $629 payment illustration?",
      "Is the Ridgeway Vehicle Service Contract optional and removable?",
    ],
  });

export const canonicalRevisedGroundTruth = {
  calculatedTotalCents: 3_471_000,
  statedTotalCents: 3_471_000,
  unexplainedCents: 0,
  evidenceCoverage: 93,
  status: "review_required",
  unresolvedConditionCount: 2,
} as const;
