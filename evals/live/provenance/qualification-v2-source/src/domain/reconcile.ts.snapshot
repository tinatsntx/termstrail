import { applyPolarity, formatCurrency } from "./currency";
import {
  linkFromClaim,
  validateClaimSources,
  validateSnapshotEvidence,
} from "./evidence";
import {
  dealSnapshotSchema,
  findingSchema,
  sourceDocumentSchema,
  sourceExtractionSchema,
  type CoverageArea,
  type DealSnapshot,
  type EvidenceClaim,
  type Finding,
  type SourceDocument,
  type SourceExtraction,
} from "./schema";

const RECONCILIATION_TOLERANCE_CENTS = 100;

export interface DealMetadata {
  dealer: string;
  buyer: string;
  vehicle: string;
  reference: string;
}

function claimsFor(
  claims: EvidenceClaim[],
  field: EvidenceClaim["field"],
): EvidenceClaim[] {
  return claims.filter((claim) => claim.field === field);
}

function firstClaim(
  claims: EvidenceClaim[],
  field: EvidenceClaim["field"],
): EvidenceClaim | undefined {
  return claims.find((claim) => claim.field === field);
}

function lastClaim(
  claims: EvidenceClaim[],
  field: EvidenceClaim["field"],
): EvidenceClaim | undefined {
  return claims.findLast((claim) => claim.field === field);
}

function productSubject(claim: EvidenceClaim): string {
  const text = [claim.label, String(claim.value), claim.condition ?? ""]
    .join(" ")
    .toLowerCase();

  if (text.includes("service contract")) return "service-contract";
  if (text.includes("protection package")) return "protection-package";

  return claim.label
    .toLowerCase()
    .replace(/\b(optionality|optional|removable|remove)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function resolvedOptionalityFor(
  product: EvidenceClaim,
  optionalityClaims: EvidenceClaim[],
): EvidenceClaim | undefined {
  const subject = productSubject(product);
  return optionalityClaims.find(
    (claim) => !claim.unresolved && productSubject(claim) === subject,
  );
}

function evidenceFor(claims: EvidenceClaim[]) {
  return claims.map(linkFromClaim);
}

function buildCoverage(
  claims: EvidenceClaim[],
  unexplainedCents: number | null,
): CoverageArea[] {
  const reconciles =
    unexplainedCents !== null &&
    Math.abs(unexplainedCents) <= RECONCILIATION_TOLERANCE_CENTS;
  const vehicleClaims = claimsFor(claims, "vehicle_identity");
  const referenceClaims = claimsFor(claims, "vehicle_reference");
  const sellingClaims = claimsFor(claims, "selling_price");
  const priceBasisClaims = claimsFor(claims, "price_basis");
  const dealerFeeClaims = claimsFor(claims, "dealer_fee");
  const dealerProductClaims = claimsFor(claims, "dealer_product");
  const serviceContractClaims = claimsFor(claims, "service_contract");
  const products = [...dealerProductClaims, ...serviceContractClaims];
  const productOptionalityClaims = claimsFor(
    claims,
    "product_optionality",
  ).filter((claim) => !claim.unresolved);
  const allProductsHaveResolvedOptionality =
    products.length > 0 &&
    products.every((product) =>
      Boolean(resolvedOptionalityFor(product, productOptionalityClaims)),
    );
  const taxClaims = claimsFor(claims, "tax");
  const governmentClaims = claimsFor(claims, "government_charge");
  const incentiveClaims = claimsFor(claims, "incentive");
  const incentiveTreatmentClaims = claimsFor(claims, "incentive_treatment");
  const incentiveEligibilityClaims = claimsFor(
    claims,
    "incentive_eligibility",
  ).filter((claim) => !claim.unresolved);
  const totalClaims = claimsFor(claims, "stated_total");
  const arithmeticClaims = claims.filter((claim) =>
    ["component_charge", "component_discount"].includes(claim.arithmeticRole),
  );
  const cashSeparationClaims = claimsFor(
    claims,
    "cash_price_separation",
  ).filter((claim) => !claim.unresolved);
  const tradeSeparationClaims = claimsFor(claims, "trade_separation").filter(
    (claim) => !claim.unresolved,
  );
  const aprClaims = claimsFor(claims, "apr").filter(
    (claim) => !claim.unresolved,
  );
  const termClaims = claimsFor(claims, "finance_term").filter(
    (claim) => !claim.unresolved,
  );
  const dueClaims = claimsFor(claims, "due_at_signing");

  const hasSufficientArithmetic =
    arithmeticClaims.some((claim) => claim.field === "selling_price") &&
    arithmeticClaims.some((claim) => claim.field === "dealer_fee") &&
    arithmeticClaims.some((claim) => claim.field === "tax") &&
    arithmeticClaims.some((claim) => claim.field === "government_charge");

  return [
    {
      key: "vehicle_identity",
      label: "Vehicle identity or stock reference",
      weight: 10,
      awarded:
        (vehicleClaims.length > 0 ? 5 : 0) +
        (referenceClaims.length > 0 ? 5 : 0),
      rationale:
        vehicleClaims.length > 0 && referenceClaims.length > 0
          ? "Vehicle and reference are both documented."
          : "Vehicle or reference evidence is incomplete.",
      evidenceClaimIds: [...vehicleClaims, ...referenceClaims].map(
        (claim) => claim.id,
      ),
    },
    {
      key: "selling_price",
      label: "Selling price",
      weight: 15,
      awarded:
        (sellingClaims.length > 0 ? 10 : 0) +
        (priceBasisClaims.length > 0 ? 5 : 0),
      rationale:
        sellingClaims.length > 0 && priceBasisClaims.length > 0
          ? "A written selling price and its cash-price basis are documented."
          : "The amount or its price basis is incomplete.",
      evidenceClaimIds: [...sellingClaims, ...priceBasisClaims].map(
        (claim) => claim.id,
      ),
    },
    {
      key: "dealer_fees_products",
      label: "Dealer fees and dealer-installed products",
      weight: 20,
      awarded:
        (dealerFeeClaims.length > 0 ? 5 : 0) +
        (dealerProductClaims.length > 0 ? 5 : 0) +
        (reconciles ? 5 : 0) +
        (allProductsHaveResolvedOptionality ? 5 : 0),
      rationale:
        "Named dealer charges are present, but complete itemization and product optionality earn separate points.",
      evidenceClaimIds: [
        ...dealerFeeClaims,
        ...dealerProductClaims,
        ...serviceContractClaims,
        ...productOptionalityClaims,
      ].map((claim) => claim.id),
    },
    {
      key: "government_charges",
      label: "Tax, title, registration, and government charges",
      weight: 15,
      awarded:
        (taxClaims.length > 0 ? 8 : 0) + (governmentClaims.length > 0 ? 7 : 0),
      rationale:
        taxClaims.length > 0 && governmentClaims.length > 0
          ? "Tax and title/registration amounts are itemized."
          : "One or more government-charge areas are missing.",
      evidenceClaimIds: [...taxClaims, ...governmentClaims].map(
        (claim) => claim.id,
      ),
    },
    {
      key: "incentives_conditions",
      label: "Incentives and eligibility conditions",
      weight: 15,
      awarded:
        (incentiveClaims.length > 0 ? 5 : 0) +
        (incentiveTreatmentClaims.length > 0 ? 5 : 0) +
        (incentiveEligibilityClaims.length > 0 ? 5 : 0),
      rationale:
        "Incentive amount, price treatment, and eligibility are scored independently.",
      evidenceClaimIds: [
        ...incentiveClaims,
        ...incentiveTreatmentClaims,
        ...incentiveEligibilityClaims,
      ].map((claim) => claim.id),
    },
    {
      key: "total_reconciliation",
      label: "Stated total and arithmetic reconciliation",
      weight: 15,
      awarded:
        (totalClaims.length > 0 ? 5 : 0) +
        (hasSufficientArithmetic ? 4 : 0) +
        (arithmeticClaims.length > 0 ? 2 : 0) +
        (reconciles ? 4 : 0),
      rationale: reconciles
        ? "The stated total is traceable and reconciles within $1."
        : totalClaims.length > 0
          ? "The stated total is traceable, but the supported line items do not reconcile."
          : "No stated total is available to reconcile.",
      evidenceClaimIds: [...totalClaims, ...arithmeticClaims].map(
        (claim) => claim.id,
      ),
    },
    {
      key: "financing_trade_cash",
      label: "Financing, trade-in, and cash-price separation",
      weight: 10,
      awarded:
        (cashSeparationClaims.length > 0 ? 3 : 0) +
        (tradeSeparationClaims.length > 0 ? 2 : 0) +
        (aprClaims.length > 0 ? 2 : 0) +
        (termClaims.length > 0 ? 2 : 0) +
        (dueClaims.length > 0 ? 1 : 0),
      rationale:
        "Cash/trade separation and due-at-signing are documented; APR and term remain separate fields.",
      evidenceClaimIds: [
        ...cashSeparationClaims,
        ...tradeSeparationClaims,
        ...aprClaims,
        ...termClaims,
        ...dueClaims,
      ].map((claim) => claim.id),
    },
  ];
}

function buildFindings(
  sources: SourceDocument[],
  claims: EvidenceClaim[],
  calculatedTotalCents: number,
  statedTotalCents: number | null,
  unexplainedCents: number | null,
): Finding[] {
  const sourceIds = sources.map((source) => source.id);
  const vehicleClaims = [
    ...claimsFor(claims, "vehicle_identity"),
    ...claimsFor(claims, "vehicle_reference"),
  ];
  const priceClaims = claimsFor(claims, "selling_price");
  const incentiveClaims = [
    ...claimsFor(claims, "incentive"),
    ...claimsFor(claims, "incentive_treatment"),
    ...claimsFor(claims, "incentive_eligibility"),
  ];
  const incentiveClaim = firstClaim(claims, "incentive");
  const incentiveEligibilityClaim = claimsFor(
    claims,
    "incentive_eligibility",
  ).find((claim) => !claim.unresolved);
  const chargeClaims = claims.filter((claim) =>
    [
      "dealer_fee",
      "dealer_product",
      "service_contract",
      "tax",
      "government_charge",
    ].includes(claim.field),
  );
  const paymentClaims = claimsFor(claims, "monthly_payment");
  const paymentClaim = lastClaim(claims, "monthly_payment");
  const dueClaim = lastClaim(claims, "due_at_signing");
  const productClaim = firstClaim(claims, "dealer_product");
  const serviceContractClaim = lastClaim(claims, "service_contract");
  const productOptionalityClaims = claimsFor(claims, "product_optionality");
  const productOptionalityClaim = productClaim
    ? resolvedOptionalityFor(productClaim, productOptionalityClaims)
    : undefined;
  const serviceContractOptionalityClaim = serviceContractClaim
    ? resolvedOptionalityFor(serviceContractClaim, productOptionalityClaims)
    : undefined;
  const aprClaim = claimsFor(claims, "apr").find((claim) => !claim.unresolved);
  const termClaim = claimsFor(claims, "finance_term").find(
    (claim) => !claim.unresolved,
  );
  const cashSeparationClaim = claimsFor(claims, "cash_price_separation").find(
    (claim) => !claim.unresolved,
  );
  const tradeSeparationClaim = claimsFor(claims, "trade_separation").find(
    (claim) => !claim.unresolved,
  );
  const arithmeticClaims = claims.filter((claim) =>
    ["component_charge", "component_discount", "stated_total"].includes(
      claim.arithmeticRole,
    ),
  );

  const findings: Finding[] = [];

  if (vehicleClaims.length > 0) {
    findings.push({
      id: "finding-documented-vehicle",
      category: "documented",
      severity: "info",
      title: "Vehicle identity is documented",
      detail: "The supplied sources contain vehicle or reference evidence.",
      evidence: evidenceFor(vehicleClaims),
      triggerEvidence: [],
      unresolvedCondition: false,
    });
  } else {
    findings.push({
      id: "finding-missing-vehicle",
      category: "missing",
      severity: "critical",
      title: "Vehicle identity is missing",
      detail: "No supplied source identifies the vehicle or reference.",
      evidence: [],
      triggerEvidence: [],
      missingReason:
        "Vehicle-identity and reference fields were absent from every extraction.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (priceClaims.length > 0) {
    const amount = priceClaims.find(
      (claim) => claim.amountCents !== undefined,
    )?.amountCents;
    findings.push({
      id: "finding-documented-price",
      category: "documented",
      severity: "material",
      title:
        amount === undefined
          ? "Selling price is documented"
          : `${formatCurrency(amount)} cash selling price`,
      detail: "The supplied sources contain written selling-price evidence.",
      evidence: evidenceFor(priceClaims),
      triggerEvidence: [],
      amountCents: amount,
      unresolvedCondition: false,
    });
  } else {
    findings.push({
      id: "finding-missing-price",
      category: "missing",
      severity: "critical",
      title: "Written selling price is missing",
      detail: "No supplied source contains a written selling price.",
      evidence: [],
      triggerEvidence: [],
      missingReason:
        "Selling-price field was absent from every supplied extraction.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (incentiveClaims.length > 0) {
    const amount = incentiveClaims.find(
      (claim) => claim.amountCents !== undefined,
    )?.amountCents;
    findings.push({
      id: "finding-documented-incentive",
      category: "documented",
      severity: "material",
      title:
        amount === undefined
          ? "Incentive treatment is documented"
          : `${formatCurrency(amount)} incentive treatment documented`,
      detail:
        "The supplied evidence states the incentive, its price treatment, or its eligibility.",
      evidence: evidenceFor(incentiveClaims),
      triggerEvidence: [],
      amountCents: amount,
      unresolvedCondition: false,
    });
  }

  if (chargeClaims.length > 0) {
    findings.push({
      id: "finding-documented-charges",
      category: "documented",
      severity: "material",
      title: "Named charges are itemized",
      detail:
        "The supplied sources itemize one or more dealer or government charges.",
      evidence: evidenceFor(chargeClaims),
      triggerEvidence: [],
      unresolvedCondition: false,
    });
  }

  if (serviceContractClaim) {
    findings.push({
      id: "finding-documented-service-contract",
      category: "documented",
      severity: "material",
      title: `${formatCurrency(serviceContractClaim.amountCents ?? 0)} service contract is now itemized`,
      detail:
        "The later response identifies the previously unexplained amount as a vehicle service contract. This documents the amount; it does not establish that the product is acceptable or optional.",
      evidence: evidenceFor([serviceContractClaim]),
      triggerEvidence: [],
      amountCents: serviceContractClaim.amountCents,
      unresolvedCondition: false,
    });
  }

  const firstPaymentClaim = paymentClaims[0];
  if (
    firstPaymentClaim &&
    paymentClaim &&
    firstPaymentClaim.id !== paymentClaim.id &&
    firstPaymentClaim.amountCents !== paymentClaim.amountCents
  ) {
    findings.push({
      id: "finding-changed-monthly-payment",
      category: "changed",
      severity: "material",
      title: `${formatCurrency(firstPaymentClaim.amountCents ?? 0)} payment changed to ${formatCurrency(paymentClaim.amountCents ?? 0)}`,
      detail:
        "A later supplied source revises the monthly payment illustration. TermsTrail records the change without evaluating the financing offer.",
      evidence: evidenceFor([firstPaymentClaim, paymentClaim]),
      triggerEvidence: [],
      unresolvedCondition: false,
    });
  }

  if (paymentClaim) {
    const paymentAmount = paymentClaim.amountCents;
    const dueAmount = dueClaim?.amountCents;
    findings.push({
      id: "finding-conditional-payment",
      category: "conditional",
      severity: "material",
      title:
        paymentAmount !== undefined && dueAmount !== undefined
          ? `${formatCurrency(paymentAmount)} payment requires ${formatCurrency(dueAmount)} at signing`
          : "A monthly payment illustration is documented",
      detail:
        "The payment illustration is tracked separately from the cash out-the-door calculation.",
      evidence: evidenceFor([paymentClaim, ...(dueClaim ? [dueClaim] : [])]),
      triggerEvidence: [],
      unresolvedCondition: false,
    });
  }

  if (
    statedTotalCents !== null &&
    unexplainedCents !== null &&
    Math.abs(unexplainedCents) > RECONCILIATION_TOLERANCE_CENTS
  ) {
    findings.push({
      id: "finding-unexplained-total",
      category: "unexplained",
      severity: "critical",
      title: `${formatCurrency(Math.abs(unexplainedCents))} is not itemized`,
      detail: `The stated ${formatCurrency(statedTotalCents)} total exceeds the ${formatCurrency(calculatedTotalCents)} supported line-item total by ${formatCurrency(Math.abs(unexplainedCents))}.`,
      evidence: evidenceFor(arithmeticClaims),
      triggerEvidence: [],
      amountCents: Math.abs(unexplainedCents),
      unresolvedCondition: false,
    });
  }

  if (statedTotalCents === null) {
    findings.push({
      id: "finding-missing-stated-total",
      category: "missing",
      severity: "critical",
      title: "Stated out-the-door total is missing",
      detail:
        "No supplied source states an out-the-door total to compare with supported line items.",
      evidence: [],
      triggerEvidence: evidenceFor(arithmeticClaims),
      missingReason:
        "Stated-total field was absent from every supplied extraction.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (incentiveClaim && !incentiveEligibilityClaim) {
    findings.push({
      id: "finding-missing-incentive-eligibility",
      category: "missing",
      severity: "critical",
      title: "Incentive eligibility is missing",
      detail:
        "An incentive is included, but no supplied source states who qualifies for it.",
      evidence: [],
      triggerEvidence: evidenceFor([incentiveClaim]),
      missingReason:
        "No resolved incentive-eligibility field was present in the supplied extractions.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (priceClaims.length > 0 && !cashSeparationClaim) {
    findings.push({
      id: "finding-missing-cash-separation",
      category: "missing",
      severity: "critical",
      title: "Cash-price separation is missing",
      detail:
        "The written price does not state whether it is independent of financing terms.",
      evidence: [],
      triggerEvidence: evidenceFor([priceClaims[0]]),
      missingReason:
        "No resolved cash-price-separation field was present in the supplied extractions.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (priceClaims.length > 0 && !tradeSeparationClaim) {
    findings.push({
      id: "finding-missing-trade-separation",
      category: "missing",
      severity: "critical",
      title: "Trade-in separation is missing",
      detail:
        "The written price does not state whether it is independent of a trade allowance or payoff.",
      evidence: [],
      triggerEvidence: evidenceFor([priceClaims[0]]),
      missingReason:
        "No resolved trade-separation field was present in the supplied extractions.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (paymentClaim && !aprClaim) {
    findings.push({
      id: "finding-missing-apr",
      category: "missing",
      severity: "material",
      title: "APR is missing from the payment illustration",
      detail: `No supplied source states the annual percentage rate used for the ${formatCurrency(paymentClaim.amountCents ?? 0)} monthly payment.`,
      evidence: [],
      triggerEvidence: evidenceFor([paymentClaim]),
      missingReason: "APR field was absent from every supplied extraction.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (paymentClaim && !termClaim) {
    findings.push({
      id: "finding-missing-term",
      category: "missing",
      severity: "material",
      title: "Payment term is missing",
      detail:
        "No supplied source states how many monthly payments are included in the illustration.",
      evidence: [],
      triggerEvidence: evidenceFor([paymentClaim]),
      missingReason:
        "Finance-term field was absent from every supplied extraction.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (productClaim && !productOptionalityClaim) {
    const amount = productClaim.amountCents;
    findings.push({
      id: "finding-missing-protection-optionality",
      category: "missing",
      severity: "material",
      title: `${productClaim.label} optionality is missing`,
      detail: `${amount === undefined ? "The product" : `The ${formatCurrency(amount)} product`} is itemized, but the supplied sources do not say whether it can be removed.`,
      evidence: [],
      triggerEvidence: evidenceFor([productClaim]),
      missingReason:
        "Product-optionality field was absent from every supplied extraction.",
      searchedSourceIds: sourceIds,
      amountCents: amount,
      unresolvedCondition: true,
    });
  }

  if (serviceContractClaim && !serviceContractOptionalityClaim) {
    const amount = serviceContractClaim.amountCents;
    findings.push({
      id: "finding-missing-service-contract-optionality",
      category: "missing",
      severity: "material",
      title: "Vehicle service contract optionality is missing",
      detail: `${amount === undefined ? "The service contract" : `The ${formatCurrency(amount)} service contract`} is itemized, but the supplied sources do not say whether it is optional or can be removed.`,
      evidence: [],
      triggerEvidence: evidenceFor([serviceContractClaim]),
      missingReason:
        "No supplied source states whether the vehicle service contract is optional or removable.",
      searchedSourceIds: sourceIds,
      amountCents: amount,
      unresolvedCondition: true,
    });
  }

  return findings.map((finding) => findingSchema.parse(finding));
}

export function reconcileDeal(
  metadata: DealMetadata,
  sources: SourceDocument[],
  extractions: SourceExtraction[],
  options: { snapshotId?: string } = {},
): DealSnapshot {
  const parsedSources = sourceDocumentSchema
    .array()
    .min(1)
    .max(4)
    .parse(sources);
  const parsedExtractions = sourceExtractionSchema.array().parse(extractions);
  const sourceIds = new Set(parsedSources.map((source) => source.id));
  const extractionSourceIds = new Set(
    parsedExtractions.map((extraction) => extraction.sourceId),
  );

  if (
    sourceIds.size !== parsedSources.length ||
    extractionSourceIds.size !== parsedExtractions.length
  ) {
    throw new Error("Each source and extraction must have a unique source id.");
  }
  if (
    [...sourceIds].some((sourceId) => !extractionSourceIds.has(sourceId)) ||
    [...extractionSourceIds].some((sourceId) => !sourceIds.has(sourceId))
  ) {
    throw new Error("Every source must have exactly one matching extraction.");
  }

  const extractionBySourceId = new Map(
    parsedExtractions.map((extraction) => [extraction.sourceId, extraction]),
  );
  const chronologicalExtractions = parsedSources.map((source) => {
    const extraction = extractionBySourceId.get(source.id);
    if (!extraction) {
      throw new Error(`Missing extraction for source ${source.id}.`);
    }
    return extraction;
  });
  const claims = chronologicalExtractions.flatMap(
    (extraction) => extraction.claims,
  );
  const sourceIssues = validateClaimSources(parsedSources, claims);
  if (sourceIssues.length > 0) {
    throw new Error(sourceIssues.join("\n"));
  }

  const componentClaims = claims.filter((claim) =>
    ["component_charge", "component_discount"].includes(claim.arithmeticRole),
  );
  const components = componentClaims.map((claim) => {
    if (claim.amountCents === undefined) {
      throw new Error(`Arithmetic claim ${claim.id} is missing amountCents.`);
    }
    const polarity =
      claim.arithmeticRole === "component_discount" ? "discount" : "charge";
    return {
      claimId: claim.id,
      label: claim.label,
      amountCents: Math.abs(claim.amountCents),
      polarity,
      signedAmountCents: applyPolarity(claim.amountCents, polarity),
    } as const;
  });
  const statedTotalClaim = claims.findLast(
    (claim) => claim.arithmeticRole === "stated_total",
  );

  const calculatedTotalCents = components.reduce(
    (sum, component) => sum + component.signedAmountCents,
    0,
  );
  const statedTotalCents = statedTotalClaim?.amountCents ?? null;
  const unexplainedCents =
    statedTotalCents === null ? null : statedTotalCents - calculatedTotalCents;
  const findings = buildFindings(
    parsedSources,
    claims,
    calculatedTotalCents,
    statedTotalCents,
    unexplainedCents,
  );
  const coverageAreas = buildCoverage(claims, unexplainedCents);
  const unresolvedConditionCount = findings.filter(
    (finding) => finding.unresolvedCondition,
  ).length;
  const hasResolvedClaim = (...fields: EvidenceClaim["field"][]) =>
    claims.some((claim) => fields.includes(claim.field) && !claim.unresolved);
  const hasResolvedStatedTotal = claims.some(
    (claim) => claim.arithmeticRole === "stated_total" && !claim.unresolved,
  );

  const criticalBaselineMissing =
    !hasResolvedClaim("vehicle_identity", "vehicle_reference") ||
    !hasResolvedClaim("selling_price") ||
    !hasResolvedStatedTotal ||
    !hasResolvedClaim("price_basis") ||
    !hasResolvedClaim("cash_price_separation") ||
    !hasResolvedClaim("trade_separation") ||
    (hasResolvedClaim("incentive") &&
      !hasResolvedClaim("incentive_eligibility"));
  const hasMaterialGap =
    unexplainedCents !== null &&
    Math.abs(unexplainedCents) > RECONCILIATION_TOLERANCE_CENTS;
  const hasChangedTerm = findings.some(
    (finding) => finding.category === "changed",
  );

  const status = criticalBaselineMissing
    ? "not_comparable_yet"
    : hasMaterialGap || hasChangedTerm || unresolvedConditionCount > 0
      ? "review_required"
      : "comparable_as_documented";

  const statusReason = criticalBaselineMissing
    ? "A critical baseline term is absent, so the supplied quote is not comparable yet."
    : hasMaterialGap && unexplainedCents !== null
      ? `The stated total contains ${formatCurrency(Math.abs(unexplainedCents))} that is not supported by the supplied line items.`
      : hasChangedTerm && unresolvedConditionCount > 0
        ? `A later source changes a material term, and ${unresolvedConditionCount} material conditions remain unresolved.`
        : hasChangedTerm
          ? "A later source changes a material term that should be reviewed."
          : unresolvedConditionCount > 0
            ? `${unresolvedConditionCount} material condition${unresolvedConditionCount === 1 ? " remains" : "s remain"} unresolved.`
            : "Required terms are documented and the supported arithmetic reconciles.";

  const snapshot = dealSnapshotSchema.parse({
    id: options.snapshotId ?? "snapshot-initial-demo",
    ...metadata,
    sourceIds: parsedSources.map((source) => source.id),
    evidenceClaims: claims,
    calculation: {
      components,
      calculatedTotalCents,
      statedTotalCents,
      unexplainedCents,
    },
    coverage: {
      score: coverageAreas.reduce((sum, area) => sum + area.awarded, 0),
      areas: coverageAreas,
    },
    status,
    statusReason,
    unresolvedConditionCount,
    findings,
  });

  const evidenceIssues = validateSnapshotEvidence(snapshot);
  if (evidenceIssues.length > 0) {
    throw new Error(evidenceIssues.join("\n"));
  }

  return snapshot;
}

export { RECONCILIATION_TOLERANCE_CENTS };
