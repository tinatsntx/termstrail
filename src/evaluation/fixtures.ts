import {
  PROMPT_VERSION,
  SCHEMA_VERSION,
  sourceDocumentSchema,
  sourceExtractionSchema,
  type DealSnapshot,
  type EvidenceClaim,
  type SourceDocument,
  type SourceExtraction,
} from "../domain/schema";
import type { DealMetadata } from "../domain/reconcile";
import {
  canonicalDeal,
  canonicalExtractions,
  canonicalSources,
} from "../fixtures/canonical";
import {
  canonicalResponseExtraction,
  canonicalResponseSource,
} from "../fixtures/canonical-response";

export const EVALUATION_VERSION = "offline-synthetic-v1";

const CONDITIONAL_PAYMENT = "finding-conditional-payment:conditional";

export const CRITICAL_EVALUATION_FIELDS = new Set<EvidenceClaim["field"]>([
  "vehicle_identity",
  "vehicle_reference",
  "selling_price",
  "dealer_fee",
  "dealer_product",
  "service_contract",
  "product_optionality",
  "tax",
  "government_charge",
  "incentive",
  "incentive_eligibility",
  "stated_total",
  "monthly_payment",
  "due_at_signing",
  "finance_term",
  "apr",
  "cash_price_separation",
  "trade_separation",
  "trade_allowance",
  "trade_payoff",
]);

interface ClaimSpec {
  key: string;
  field: EvidenceClaim["field"];
  label: string;
  value: EvidenceClaim["value"];
  amountCents?: number;
  polarity: EvidenceClaim["polarity"];
  arithmeticRole: EvidenceClaim["arithmeticRole"];
  text: string;
  unresolved?: boolean;
  condition?: string;
}

export interface EvaluationGroundTruth {
  calculation: {
    calculatedTotalCents: number;
    statedTotalCents: number | null;
    unexplainedCents: number | null;
  };
  coverageScore: number;
  status: DealSnapshot["status"];
  unresolvedConditionCount: number;
  riskFindingPairs: string[];
}

export interface SyntheticEvaluationFixture {
  id: string;
  title: string;
  description: string;
  metadata: DealMetadata;
  sources: SourceDocument[];
  extractions: SourceExtraction[];
  truthExtractions: SourceExtraction[];
  groundTruth: EvaluationGroundTruth;
  knownFailure?: string;
}

function baseClaims(): ClaimSpec[] {
  return [
    {
      key: "vehicle",
      field: "vehicle_identity",
      label: "Vehicle",
      value: "2026 Evaluation Sedan",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "Vehicle: 2026 Evaluation Sedan",
    },
    {
      key: "reference",
      field: "vehicle_reference",
      label: "Reference",
      value: "EVAL-REFERENCE",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "Reference: EVAL-REFERENCE",
    },
    {
      key: "price",
      field: "selling_price",
      label: "Cash selling price",
      value: "$25,000",
      amountCents: 2_500_000,
      polarity: "charge",
      arithmeticRole: "component_charge",
      text: "Cash selling price: $25,000",
    },
    {
      key: "price-basis",
      field: "price_basis",
      label: "Price basis",
      value: "Written cash price before listed charges",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "Price basis: written cash price before listed charges",
    },
    {
      key: "dealer-fee",
      field: "dealer_fee",
      label: "Documentation fee",
      value: "$500",
      amountCents: 50_000,
      polarity: "charge",
      arithmeticRole: "component_charge",
      text: "Documentation fee: $500",
    },
    {
      key: "product",
      field: "dealer_product",
      label: "Evaluation Protection Package",
      value: "$1,000",
      amountCents: 100_000,
      polarity: "charge",
      arithmeticRole: "component_charge",
      text: "Evaluation Protection Package: $1,000",
    },
    {
      key: "product-optionality",
      field: "product_optionality",
      label: "Evaluation Protection Package optionality",
      value: "Optional and removable",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "The Evaluation Protection Package is optional and removable.",
    },
    {
      key: "tax",
      field: "tax",
      label: "Sales tax",
      value: "$1,600",
      amountCents: 160_000,
      polarity: "charge",
      arithmeticRole: "component_charge",
      text: "Sales tax: $1,600",
    },
    {
      key: "government",
      field: "government_charge",
      label: "Title and registration",
      value: "$300",
      amountCents: 30_000,
      polarity: "charge",
      arithmeticRole: "component_charge",
      text: "Title and registration: $300",
    },
    {
      key: "incentive",
      field: "incentive",
      label: "Evaluation Customer Bonus",
      value: "$1,000",
      amountCents: 100_000,
      polarity: "discount",
      arithmeticRole: "included",
      text: "The $1,000 Evaluation Customer Bonus is included in the cash price.",
    },
    {
      key: "incentive-treatment",
      field: "incentive_treatment",
      label: "Bonus treatment",
      value: "Included in cash selling price",
      polarity: "neutral",
      arithmeticRole: "included",
      text: "Bonus treatment: included in cash selling price",
    },
    {
      key: "incentive-eligibility",
      field: "incentive_eligibility",
      label: "Bonus eligibility",
      value: "Available to every retail buyer",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "Bonus eligibility: available to every retail buyer",
    },
    {
      key: "total",
      field: "stated_total",
      label: "Stated out-the-door total",
      value: "$28,400",
      amountCents: 2_840_000,
      polarity: "charge",
      arithmeticRole: "stated_total",
      text: "Stated out-the-door total: $28,400",
    },
    {
      key: "cash-separation",
      field: "cash_price_separation",
      label: "Cash-price separation",
      value: "Cash price independent of financing",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "The cash price is independent of financing.",
    },
    {
      key: "trade-separation",
      field: "trade_separation",
      label: "Trade-in separation",
      value: "No trade allowance or payoff included",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "No trade allowance or payoff is included in the cash price.",
    },
    {
      key: "payment",
      field: "monthly_payment",
      label: "Monthly payment illustration",
      value: "$450",
      amountCents: 45_000,
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "Payment illustration: $450 per month",
    },
    {
      key: "due",
      field: "due_at_signing",
      label: "Due at signing",
      value: "$2,000",
      amountCents: 200_000,
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "Due at signing: $2,000",
    },
    {
      key: "apr",
      field: "apr",
      label: "APR",
      value: "5.9%",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "APR: 5.9%",
    },
    {
      key: "term",
      field: "finance_term",
      label: "Finance term",
      value: "60 monthly payments",
      polarity: "neutral",
      arithmeticRole: "informational",
      text: "Finance term: 60 monthly payments",
    },
  ];
}

function omitKeys(claims: ClaimSpec[], ...keys: string[]) {
  const omitted = new Set(keys);
  return claims.filter((claim) => !omitted.has(claim.key));
}

function replaceClaim(
  claims: ClaimSpec[],
  key: string,
  replacement: Partial<ClaimSpec>,
) {
  return claims.map((claim) =>
    claim.key === key ? { ...claim, ...replacement } : claim,
  );
}

function sourceConfig(index: number) {
  const variants = [
    { kind: "text", mimeType: "text/plain", suffix: "txt" },
    { kind: "image", mimeType: "image/png", suffix: "png" },
    { kind: "pdf", mimeType: "application/pdf", suffix: "pdf" },
  ] as const;
  return variants[index % variants.length];
}

function materializeClaims(
  fixtureId: string,
  source: SourceDocument,
  truthClaims: ClaimSpec[],
  extractedClaims: ClaimSpec[],
): EvidenceClaim[] {
  return extractedClaims.map((claim) => {
    const lineIndex = truthClaims.findIndex((truth) => truth.key === claim.key);
    if (lineIndex < 0) {
      throw new Error(
        `Extracted claim ${claim.key} is absent from source truth.`,
      );
    }
    return {
      id: `claim-eval-${fixtureId}-${claim.key}`,
      sourceId: source.id,
      field: claim.field,
      label: claim.label,
      value: claim.value,
      amountCents: claim.amountCents,
      polarity: claim.polarity,
      arithmeticRole: claim.arithmeticRole,
      locator: {
        label: `Synthetic source, line ${lineIndex + 2}`,
        page: source.kind === "pdf" ? 1 : undefined,
      },
      excerpt: truthClaims[lineIndex].text,
      confidence: 0.99,
      condition: claim.condition,
      unresolved: claim.unresolved ?? false,
    };
  });
}

function buildFixture(options: {
  number: number;
  id: string;
  title: string;
  description: string;
  truthClaims: ClaimSpec[];
  extractedClaims?: ClaimSpec[];
  groundTruth: EvaluationGroundTruth;
  knownFailure?: string;
}): SyntheticEvaluationFixture {
  const config = sourceConfig(options.number);
  const source = sourceDocumentSchema.parse({
    id: `source-eval-${options.id}`,
    name: `fictional-${options.id}.${config.suffix}`,
    kind: config.kind,
    mimeType: config.mimeType,
    locatorLabel: config.kind === "pdf" ? "PDF page 1" : "Synthetic source",
    content: [
      "SYNTHETIC EVALUATION — NOT A REAL OFFER",
      ...options.truthClaims.map((claim) => claim.text),
    ].join("\n"),
    synthetic: true,
  });
  const extractedClaims = options.extractedClaims ?? options.truthClaims;

  function extraction(claims: ClaimSpec[]): SourceExtraction {
    return sourceExtractionSchema.parse({
      sourceId: source.id,
      providerMode: "mock",
      model: "termstrail-evaluation-mock-v1",
      promptVersion: PROMPT_VERSION,
      schemaVersion: SCHEMA_VERSION,
      claims: materializeClaims(
        options.id,
        source,
        options.truthClaims,
        claims,
      ),
      clarificationPoints: [],
    });
  }

  return {
    id: options.id,
    title: options.title,
    description: options.description,
    metadata: {
      dealer: `Fictional Evaluation Dealer ${String(options.number).padStart(2, "0")}`,
      buyer: "Evaluation Buyer",
      vehicle: `2026 Evaluation Sedan ${String(options.number).padStart(2, "0")}`,
      reference: `EVAL-${String(options.number).padStart(3, "0")}`,
    },
    sources: [source],
    extractions: [extraction(extractedClaims)],
    truthExtractions: [extraction(options.truthClaims)],
    groundTruth: options.groundTruth,
    knownFailure: options.knownFailure,
  };
}

function canonicalFixture(
  id: string,
  title: string,
  description: string,
  sources: SourceDocument[],
  extractions: SourceExtraction[],
  groundTruth: EvaluationGroundTruth,
): SyntheticEvaluationFixture {
  return {
    id,
    title,
    description,
    metadata: canonicalDeal,
    sources,
    extractions,
    truthExtractions: extractions,
    groundTruth,
  };
}

const clean = baseClaims();
const missingApr = omitKeys(baseClaims(), "apr");
const missingTerm = omitKeys(baseClaims(), "term");
const missingProductOptionality = omitKeys(baseClaims(), "product-optionality");
const gap = replaceClaim(baseClaims(), "total", {
  value: "$29,900",
  amountCents: 2_990_000,
  text: "Stated out-the-door total: $29,900",
});
const missingTotal = omitKeys(baseClaims(), "total");
const missingVehicle = omitKeys(baseClaims(), "vehicle", "reference");
const missingPrice = replaceClaim(omitKeys(baseClaims(), "price"), "total", {
  value: "$3,400",
  amountCents: 340_000,
  text: "Stated out-the-door total: $3,400",
});
const missingEligibility = omitKeys(baseClaims(), "incentive-eligibility");
const missingCashSeparation = omitKeys(baseClaims(), "cash-separation");
const missingTradeSeparation = omitKeys(baseClaims(), "trade-separation");
const noDealerFee = replaceClaim(
  omitKeys(baseClaims(), "dealer-fee"),
  "total",
  {
    value: "$27,900",
    amountCents: 2_790_000,
    text: "Stated out-the-door total: $27,900",
  },
);
const noDealerProduct = replaceClaim(
  omitKeys(baseClaims(), "product", "product-optionality"),
  "total",
  {
    value: "$27,400",
    amountCents: 2_740_000,
    text: "Stated out-the-door total: $27,400",
  },
);
const serviceContract: ClaimSpec = {
  key: "service-contract",
  field: "service_contract",
  label: "Evaluation Vehicle Service Contract",
  value: "$800",
  amountCents: 80_000,
  polarity: "charge",
  arithmeticRole: "component_charge",
  text: "Evaluation Vehicle Service Contract: $800",
};
const serviceOptionality: ClaimSpec = {
  key: "service-optionality",
  field: "product_optionality",
  label: "Evaluation Vehicle Service Contract optionality",
  value: "Optional and removable",
  polarity: "neutral",
  arithmeticRole: "informational",
  text: "The Evaluation Vehicle Service Contract is optional and removable.",
};
const withService = replaceClaim(
  [...baseClaims(), serviceContract, serviceOptionality],
  "total",
  {
    value: "$29,200",
    amountCents: 2_920_000,
    text: "Stated out-the-door total: $29,200",
  },
);
const withUnresolvedService = replaceClaim(
  [...baseClaims(), serviceContract],
  "total",
  {
    value: "$29,200",
    amountCents: 2_920_000,
    text: "Stated out-the-door total: $29,200",
  },
);
const withTradeAllowance = replaceClaim(
  [
    ...baseClaims(),
    {
      key: "trade-allowance",
      field: "trade_allowance",
      label: "Trade-in allowance",
      value: "$2,000",
      amountCents: 200_000,
      polarity: "discount",
      arithmeticRole: "component_discount",
      text: "Trade-in allowance: $2,000",
    },
  ],
  "total",
  {
    value: "$26,400",
    amountCents: 2_640_000,
    text: "Stated out-the-door total: $26,400",
  },
);
const decimalCents = replaceClaim(
  replaceClaim(baseClaims(), "price", {
    value: "$25,000.99",
    amountCents: 2_500_099,
    text: "Cash selling price: $25,000.99",
  }),
  "total",
  {
    value: "$28,400.99",
    amountCents: 2_840_099,
    text: "Stated out-the-door total: $28,400.99",
  },
);

export const syntheticEvaluationFixtures: SyntheticEvaluationFixture[] = [
  canonicalFixture(
    "canonical-initial",
    "Canonical initial discrepancy",
    "The judge-facing initial Ridgeway trail.",
    canonicalSources,
    canonicalExtractions,
    {
      calculation: {
        calculatedTotalCents: 3_249_000,
        statedTotalCents: 3_471_000,
        unexplainedCents: 222_000,
      },
      coverageScore: 82,
      status: "review_required",
      unresolvedConditionCount: 3,
      riskFindingPairs: [
        CONDITIONAL_PAYMENT,
        "finding-unexplained-total:unexplained",
        "finding-missing-apr:missing",
        "finding-missing-term:missing",
        "finding-missing-protection-optionality:missing",
      ],
    },
  ),
  canonicalFixture(
    "canonical-revised",
    "Canonical dealer response",
    "The Ridgeway response resolves the amount but preserves open conditions.",
    [...canonicalSources, canonicalResponseSource],
    [...canonicalExtractions, canonicalResponseExtraction],
    {
      calculation: {
        calculatedTotalCents: 3_471_000,
        statedTotalCents: 3_471_000,
        unexplainedCents: 0,
      },
      coverageScore: 93,
      status: "review_required",
      unresolvedConditionCount: 2,
      riskFindingPairs: [
        "finding-changed-monthly-payment:changed",
        CONDITIONAL_PAYMENT,
        "finding-missing-apr:missing",
        "finding-missing-service-contract-optionality:missing",
      ],
    },
  ),
  buildFixture({
    number: 3,
    id: "complete-quote",
    title: "Complete reconciled quote",
    description: "Every scored term is documented and arithmetic reconciles.",
    truthClaims: clean,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 100,
      status: "comparable_as_documented",
      unresolvedConditionCount: 0,
      riskFindingPairs: [CONDITIONAL_PAYMENT],
    },
  }),
  buildFixture({
    number: 4,
    id: "missing-apr",
    title: "APR absent",
    description: "The payment illustration omits its annual percentage rate.",
    truthClaims: missingApr,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 98,
      status: "review_required",
      unresolvedConditionCount: 1,
      riskFindingPairs: [CONDITIONAL_PAYMENT, "finding-missing-apr:missing"],
    },
  }),
  buildFixture({
    number: 5,
    id: "mock-misses-apr",
    title: "Known extraction miss",
    description:
      "The source states APR, while the committed mock output deliberately omits it to prove that the evaluation reports a failure.",
    truthClaims: clean,
    extractedClaims: missingApr,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 100,
      status: "comparable_as_documented",
      unresolvedConditionCount: 0,
      riskFindingPairs: [CONDITIONAL_PAYMENT],
    },
    knownFailure:
      "The offline mock extraction omits a source-stated APR, so the downstream trail correctly exposes a missing-APR finding but does not match source ground truth.",
  }),
  buildFixture({
    number: 6,
    id: "missing-term",
    title: "Finance term absent",
    description: "The payment count is not supplied.",
    truthClaims: missingTerm,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 98,
      status: "review_required",
      unresolvedConditionCount: 1,
      riskFindingPairs: [CONDITIONAL_PAYMENT, "finding-missing-term:missing"],
    },
  }),
  buildFixture({
    number: 7,
    id: "missing-product-optionality",
    title: "Protection-package optionality absent",
    description: "A dealer product is itemized but removability is unstated.",
    truthClaims: missingProductOptionality,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 95,
      status: "review_required",
      unresolvedConditionCount: 1,
      riskFindingPairs: [
        CONDITIONAL_PAYMENT,
        "finding-missing-protection-optionality:missing",
      ],
    },
  }),
  buildFixture({
    number: 8,
    id: "unexplained-gap",
    title: "Unexplained stated-total gap",
    description: "The stated total exceeds supported components by $1,500.",
    truthClaims: gap,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_990_000,
        unexplainedCents: 150_000,
      },
      coverageScore: 91,
      status: "review_required",
      unresolvedConditionCount: 0,
      riskFindingPairs: [
        CONDITIONAL_PAYMENT,
        "finding-unexplained-total:unexplained",
      ],
    },
  }),
  buildFixture({
    number: 9,
    id: "missing-stated-total",
    title: "Stated total absent",
    description: "Components exist without a written out-the-door total.",
    truthClaims: missingTotal,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: null,
        unexplainedCents: null,
      },
      coverageScore: 86,
      status: "not_comparable_yet",
      unresolvedConditionCount: 1,
      riskFindingPairs: [
        CONDITIONAL_PAYMENT,
        "finding-missing-stated-total:missing",
      ],
    },
  }),
  buildFixture({
    number: 10,
    id: "missing-vehicle",
    title: "Vehicle identity absent",
    description: "Neither a vehicle identity nor a reference is supplied.",
    truthClaims: missingVehicle,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 90,
      status: "not_comparable_yet",
      unresolvedConditionCount: 1,
      riskFindingPairs: [
        "finding-missing-vehicle:missing",
        CONDITIONAL_PAYMENT,
      ],
    },
  }),
  buildFixture({
    number: 11,
    id: "missing-selling-price",
    title: "Selling price absent",
    description: "The remaining itemized components reconcile without a price.",
    truthClaims: missingPrice,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 340_000,
        statedTotalCents: 340_000,
        unexplainedCents: 0,
      },
      coverageScore: 86,
      status: "not_comparable_yet",
      unresolvedConditionCount: 1,
      riskFindingPairs: ["finding-missing-price:missing", CONDITIONAL_PAYMENT],
    },
  }),
  buildFixture({
    number: 12,
    id: "missing-incentive-eligibility",
    title: "Incentive eligibility absent",
    description: "An included bonus has no qualification terms.",
    truthClaims: missingEligibility,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 95,
      status: "not_comparable_yet",
      unresolvedConditionCount: 1,
      riskFindingPairs: [
        CONDITIONAL_PAYMENT,
        "finding-missing-incentive-eligibility:missing",
      ],
    },
  }),
  buildFixture({
    number: 13,
    id: "missing-cash-separation",
    title: "Cash-price separation absent",
    description: "The price does not state whether financing is required.",
    truthClaims: missingCashSeparation,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 97,
      status: "not_comparable_yet",
      unresolvedConditionCount: 1,
      riskFindingPairs: [
        CONDITIONAL_PAYMENT,
        "finding-missing-cash-separation:missing",
      ],
    },
  }),
  buildFixture({
    number: 14,
    id: "missing-trade-separation",
    title: "Trade-in separation absent",
    description: "The price does not separate trade allowance or payoff.",
    truthClaims: missingTradeSeparation,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_000,
        statedTotalCents: 2_840_000,
        unexplainedCents: 0,
      },
      coverageScore: 98,
      status: "not_comparable_yet",
      unresolvedConditionCount: 1,
      riskFindingPairs: [
        CONDITIONAL_PAYMENT,
        "finding-missing-trade-separation:missing",
      ],
    },
  }),
  buildFixture({
    number: 15,
    id: "no-dealer-fee",
    title: "No dealer fee",
    description: "A reconciled quote legitimately contains no dealer fee.",
    truthClaims: noDealerFee,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_790_000,
        statedTotalCents: 2_790_000,
        unexplainedCents: 0,
      },
      coverageScore: 91,
      status: "comparable_as_documented",
      unresolvedConditionCount: 0,
      riskFindingPairs: [CONDITIONAL_PAYMENT],
    },
  }),
  buildFixture({
    number: 16,
    id: "no-dealer-product",
    title: "No dealer-installed product",
    description: "A quote reconciles without an add-on product.",
    truthClaims: noDealerProduct,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_740_000,
        statedTotalCents: 2_740_000,
        unexplainedCents: 0,
      },
      coverageScore: 90,
      status: "comparable_as_documented",
      unresolvedConditionCount: 0,
      riskFindingPairs: [CONDITIONAL_PAYMENT],
    },
  }),
  buildFixture({
    number: 17,
    id: "optional-service-contract",
    title: "Optional service contract",
    description: "A service contract is itemized and explicitly removable.",
    truthClaims: withService,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_920_000,
        statedTotalCents: 2_920_000,
        unexplainedCents: 0,
      },
      coverageScore: 100,
      status: "comparable_as_documented",
      unresolvedConditionCount: 0,
      riskFindingPairs: [CONDITIONAL_PAYMENT],
    },
  }),
  buildFixture({
    number: 18,
    id: "service-contract-optionality-absent",
    title: "Service-contract optionality absent",
    description: "The contract amount is known while removability is not.",
    truthClaims: withUnresolvedService,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_920_000,
        statedTotalCents: 2_920_000,
        unexplainedCents: 0,
      },
      coverageScore: 95,
      status: "review_required",
      unresolvedConditionCount: 1,
      riskFindingPairs: [
        CONDITIONAL_PAYMENT,
        "finding-missing-service-contract-optionality:missing",
      ],
    },
  }),
  buildFixture({
    number: 19,
    id: "trade-allowance-discount",
    title: "Trade allowance sign",
    description: "A trade allowance reduces the supported total.",
    truthClaims: withTradeAllowance,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_640_000,
        statedTotalCents: 2_640_000,
        unexplainedCents: 0,
      },
      coverageScore: 100,
      status: "comparable_as_documented",
      unresolvedConditionCount: 0,
      riskFindingPairs: [CONDITIONAL_PAYMENT],
    },
  }),
  buildFixture({
    number: 20,
    id: "decimal-cent-arithmetic",
    title: "Cent-precise arithmetic",
    description: "Currency values retain cents without floating-point drift.",
    truthClaims: decimalCents,
    groundTruth: {
      calculation: {
        calculatedTotalCents: 2_840_099,
        statedTotalCents: 2_840_099,
        unexplainedCents: 0,
      },
      coverageScore: 100,
      status: "comparable_as_documented",
      unresolvedConditionCount: 0,
      riskFindingPairs: [CONDITIONAL_PAYMENT],
    },
  }),
];

if (syntheticEvaluationFixtures.length !== 20) {
  throw new Error(
    "The offline evaluation set must contain exactly 20 fixtures.",
  );
}
