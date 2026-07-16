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

function lastClaim(
  claims: EvidenceClaim[],
  field: EvidenceClaim["field"],
): EvidenceClaim | undefined {
  return claims.findLast((claim) => claim.field === field);
}

function productSubject(claim: EvidenceClaim): string {
  return normalizedLabel(claim.label)
    .replace(/\b(optionality|optional|removable|remove|removed)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function normalizedLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(revised|confirmed|updated|new|earlier|current)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const INCENTIVE_ROLE_TOKENS = new Set([
  "applied",
  "availability",
  "available",
  "condition",
  "conditions",
  "documented",
  "eligibility",
  "eligible",
  "included",
  "qualification",
  "qualifications",
  "qualifies",
  "qualifying",
  "terms",
  "treatment",
]);

const GENERIC_INCENTIVE_TOKENS = new Set([
  ...INCENTIVE_ROLE_TOKENS,
  "bonus",
  "cash",
  "customer",
  "discount",
  "incentive",
  "offer",
  "price",
  "program",
  "rebate",
  "retail",
]);

function words(value: string): string[] {
  return value.toLowerCase().match(/[a-z][a-z0-9]*/g) ?? [];
}

function incentiveSubject(claim: EvidenceClaim): string {
  const subject = normalizedLabel(claim.label)
    .split("-")
    .filter((token) => token && !INCENTIVE_ROLE_TOKENS.has(token))
    .join("-");
  return subject || normalizedLabel(claim.label) || claim.id;
}

function incentiveDiscriminators(claim: EvidenceClaim): Set<string> {
  return new Set(
    words([claim.label, String(claim.value), claim.condition ?? ""].join(" "))
      .filter((token) => token.length > 2)
      .filter((token) => !GENERIC_INCENTIVE_TOKENS.has(token)),
  );
}

function incentiveSupportAssignments(
  incentives: EvidenceClaim[],
  supportClaims: EvidenceClaim[],
  options: { resolvedOnly: boolean },
): Map<string, EvidenceClaim> {
  const candidates = options.resolvedOnly
    ? supportClaims.filter((claim) => !claim.unresolved)
    : supportClaims;
  const assignments = new Map<string, EvidenceClaim>();
  const usedCandidateIds = new Set<string>();

  // Prefer exact normalized subjects. This covers generic but distinct names
  // such as "Customer Bonus" and "Retail Rebate" without relying on tokens.
  for (const incentive of incentives) {
    const exact = candidates.findLast(
      (candidate) =>
        !usedCandidateIds.has(candidate.id) &&
        incentiveSubject(candidate) === incentiveSubject(incentive),
    );
    if (exact) {
      assignments.set(incentive.id, exact);
      usedCandidateIds.add(exact.id);
    }
  }

  const remainingIncentives = () =>
    incentives.filter((incentive) => !assignments.has(incentive.id));
  const remainingCandidates = () =>
    candidates.filter((candidate) => !usedCandidateIds.has(candidate.id));

  // A single remaining pair is unambiguous even when the support label is
  // generic (for example, "Bonus eligibility").
  if (
    remainingIncentives().length === 1 &&
    remainingCandidates().length === 1
  ) {
    const incentive = remainingIncentives()[0];
    const candidate = remainingCandidates()[0];
    assignments.set(incentive.id, candidate);
    usedCandidateIds.add(candidate.id);
  }

  // Token fallback is accepted only for mutual one-to-one matches. Repeating
  // until stable lets earlier unambiguous pairs disambiguate later ones while
  // ensuring that one support claim can never satisfy two incentives.
  let assignedInPass = true;
  while (assignedInPass) {
    assignedInPass = false;
    const openIncentives = remainingIncentives();
    const openCandidates = remainingCandidates();
    const candidateMatches = new Map<string, EvidenceClaim[]>();
    const incentiveMatches = new Map<string, EvidenceClaim[]>();

    for (const incentive of openIncentives) {
      const discriminator = incentiveDiscriminators(incentive);
      const matches =
        discriminator.size === 0
          ? []
          : openCandidates.filter((candidate) =>
              [...incentiveDiscriminators(candidate)].some((token) =>
                discriminator.has(token),
              ),
            );
      incentiveMatches.set(incentive.id, matches);
      for (const candidate of matches) {
        candidateMatches.set(candidate.id, [
          ...(candidateMatches.get(candidate.id) ?? []),
          incentive,
        ]);
      }
    }

    for (const incentive of openIncentives) {
      const matches = incentiveMatches.get(incentive.id) ?? [];
      const candidate = matches.length === 1 ? matches[0] : undefined;
      if (
        candidate &&
        (candidateMatches.get(candidate.id) ?? []).length === 1
      ) {
        assignments.set(incentive.id, candidate);
        usedCandidateIds.add(candidate.id);
        assignedInPass = true;
      }
    }
  }

  return assignments;
}

function incentiveSupportFor(
  incentive: EvidenceClaim,
  incentives: EvidenceClaim[],
  supportClaims: EvidenceClaim[],
  options: { resolvedOnly: boolean },
): EvidenceClaim | undefined {
  return incentiveSupportAssignments(incentives, supportClaims, options).get(
    incentive.id,
  );
}

function resolvedIncentiveSupportFor(
  incentive: EvidenceClaim,
  incentives: EvidenceClaim[],
  supportClaims: EvidenceClaim[],
): EvidenceClaim | undefined {
  return incentiveSupportFor(incentive, incentives, supportClaims, {
    resolvedOnly: true,
  });
}

function subjectFindingId(
  base: string,
  subject: string,
  subjectIndex: number,
): string {
  if (subjectIndex === 0) return base;
  return `${base}-${subject || "subject"}`.slice(0, 120);
}

const SUBJECT_KEYED_FIELDS = new Set<EvidenceClaim["field"]>([
  "dealer_fee",
  "dealer_product",
  "service_contract",
  "tax",
  "government_charge",
  "product_optionality",
]);

function semanticClaimKey(claim: EvidenceClaim): string {
  if (
    claim.field === "dealer_product" ||
    claim.field === "service_contract" ||
    claim.field === "product_optionality"
  ) {
    return `${claim.field}:${productSubject(claim)}`;
  }
  if (
    claim.field === "incentive" ||
    claim.field === "incentive_treatment" ||
    claim.field === "incentive_eligibility"
  ) {
    return `${claim.field}:${incentiveSubject(claim)}`;
  }
  if (SUBJECT_KEYED_FIELDS.has(claim.field)) {
    return `${claim.field}:${normalizedLabel(claim.label)}`;
  }
  return claim.field;
}

function latestSemanticClaims(claims: EvidenceClaim[]): EvidenceClaim[] {
  const latest = new Map<string, EvidenceClaim>();
  for (const claim of claims) latest.set(semanticClaimKey(claim), claim);
  return [...latest.values()];
}

function arithmeticComponentKey(claim: EvidenceClaim): string {
  if (claim.field === "dealer_product" || claim.field === "service_contract") {
    return `${claim.field}:${productSubject(claim)}`;
  }
  if (
    claim.field === "dealer_fee" ||
    claim.field === "tax" ||
    claim.field === "government_charge" ||
    claim.field === "incentive"
  ) {
    return `${claim.field}:${normalizedLabel(claim.label)}`;
  }
  return claim.field;
}

function latestArithmeticComponents(claims: EvidenceClaim[]) {
  const latest = new Map<string, EvidenceClaim>();
  for (const claim of claims) {
    if (
      claim.arithmeticRole === "component_charge" ||
      claim.arithmeticRole === "component_discount"
    ) {
      latest.set(arithmeticComponentKey(claim), claim);
    }
  }
  return [...latest.values()];
}

function claimChanged(previous: EvidenceClaim, current: EvidenceClaim) {
  return (
    previous.value !== current.value ||
    previous.amountCents !== current.amountCents ||
    previous.condition !== current.condition ||
    previous.unresolved !== current.unresolved
  );
}

function displayClaimValue(claim: EvidenceClaim) {
  return claim.amountCents === undefined
    ? String(claim.value)
    : formatCurrency(claim.amountCents);
}

function changedFindingTitle(previous: EvidenceClaim, current: EvidenceClaim) {
  if (current.field === "monthly_payment") {
    return `${displayClaimValue(previous)} payment changed to ${displayClaimValue(current)}`;
  }
  const label = current.label.replace(/^Revised\s+/i, "");
  return `${label} changed from ${displayClaimValue(previous)} to ${displayClaimValue(current)}`.slice(
    0,
    140,
  );
}

function buildChangedFindings(claims: EvidenceClaim[]): Finding[] {
  const histories = new Map<string, EvidenceClaim[]>();
  for (const claim of claims) {
    const key = semanticClaimKey(claim);
    const history = histories.get(key) ?? [];
    history.push(claim);
    histories.set(key, history);
  }

  const findings: Finding[] = [];
  for (const [key, history] of histories) {
    const previous = history[0];
    const current = history.at(-1);
    if (
      !previous ||
      !current ||
      previous.id === current.id ||
      !claimChanged(previous, current)
    ) {
      continue;
    }
    const idKey = key.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    findings.push({
      id: `finding-changed-${idKey}`.slice(0, 120),
      category: "changed",
      severity:
        current.field === "selling_price" || current.field === "stated_total"
          ? "critical"
          : "material",
      title: changedFindingTitle(previous, current),
      detail:
        "A later supplied source changes a material written term. TermsTrail preserves both evidence points without judging the revised offer.",
      evidence: evidenceFor([previous, current]),
      triggerEvidence: [],
      amountCents: current.amountCents,
      unresolvedCondition: current.unresolved,
    });
  }
  return findings;
}

function resolvedOptionalityFor(
  product: EvidenceClaim,
  optionalityClaims: EvidenceClaim[],
): EvidenceClaim | undefined {
  const subject = productSubject(product);
  return optionalityClaims.findLast(
    (claim) => !claim.unresolved && productSubject(claim) === subject,
  );
}

function unresolvedOptionalityFor(
  product: EvidenceClaim,
  optionalityClaims: EvidenceClaim[],
): EvidenceClaim | undefined {
  const subject = productSubject(product);
  return optionalityClaims.findLast(
    (claim) => claim.unresolved && productSubject(claim) === subject,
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
  const incentiveEligibilityClaims = claimsFor(claims, "incentive_eligibility");
  const allIncentivesHaveResolvedTreatment =
    incentiveClaims.length > 0 &&
    incentiveClaims.every((incentive) =>
      Boolean(
        resolvedIncentiveSupportFor(
          incentive,
          incentiveClaims,
          incentiveTreatmentClaims,
        ),
      ),
    );
  const allIncentivesHaveResolvedEligibility =
    incentiveClaims.length > 0 &&
    incentiveClaims.every((incentive) =>
      Boolean(
        resolvedIncentiveSupportFor(
          incentive,
          incentiveClaims,
          incentiveEligibilityClaims,
        ),
      ),
    );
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
        (allIncentivesHaveResolvedTreatment ? 5 : 0) +
        (allIncentivesHaveResolvedEligibility ? 5 : 0),
      rationale:
        "Incentive amounts, price treatment, and subject-matched eligibility are scored independently; every listed incentive must be covered for the condition points.",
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
  effectiveClaims: EvidenceClaim[],
  historicalClaims: EvidenceClaim[],
  calculatedTotalCents: number,
  statedTotalCents: number | null,
  unexplainedCents: number | null,
): Finding[] {
  const claims = effectiveClaims;
  const sourceIds = sources.map((source) => source.id);
  const vehicleClaims = [
    ...claimsFor(claims, "vehicle_identity"),
    ...claimsFor(claims, "vehicle_reference"),
  ];
  const priceClaims = claimsFor(claims, "selling_price");
  const incentiveAmountClaims = claimsFor(claims, "incentive");
  const incentiveTreatmentClaims = claimsFor(claims, "incentive_treatment");
  const incentiveEligibilityClaims = claimsFor(claims, "incentive_eligibility");
  const incentiveClaims = [
    ...incentiveAmountClaims,
    ...incentiveTreatmentClaims,
    ...incentiveEligibilityClaims,
  ];
  const chargeClaims = claims.filter((claim) =>
    [
      "dealer_fee",
      "dealer_product",
      "service_contract",
      "tax",
      "government_charge",
    ].includes(claim.field),
  );
  const paymentClaim = lastClaim(claims, "monthly_payment");
  const dueClaim = lastClaim(claims, "due_at_signing");
  const productClaims = claimsFor(claims, "dealer_product");
  const serviceContractClaims = claimsFor(claims, "service_contract");
  const productOptionalityClaims = claimsFor(claims, "product_optionality");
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
    const vehicleEvidenceUnresolved = vehicleClaims.every(
      (claim) => claim.unresolved,
    );
    findings.push({
      id: "finding-documented-vehicle",
      category: "documented",
      severity: vehicleEvidenceUnresolved ? "critical" : "info",
      title: vehicleEvidenceUnresolved
        ? "Vehicle identity is stated but unresolved"
        : "Vehicle identity is documented",
      detail: vehicleEvidenceUnresolved
        ? "The supplied sources state vehicle or reference evidence, but none of it is resolved enough to establish the quote identity."
        : "The supplied sources contain resolved vehicle or reference evidence.",
      evidence: evidenceFor(vehicleClaims),
      triggerEvidence: [],
      unresolvedCondition: vehicleEvidenceUnresolved,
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
    const priceEvidenceUnresolved = priceClaims.every(
      (claim) => claim.unresolved,
    );
    const amount = priceClaims.find(
      (claim) => claim.amountCents !== undefined,
    )?.amountCents;
    findings.push({
      id: "finding-documented-price",
      category: "documented",
      severity: "material",
      title: priceEvidenceUnresolved
        ? "Selling price is stated but unresolved"
        : amount === undefined
          ? "Selling price is documented"
          : `${formatCurrency(amount)} cash selling price`,
      detail: priceEvidenceUnresolved
        ? "The supplied sources state a selling price, but its meaning remains unresolved."
        : "The supplied sources contain resolved written selling-price evidence.",
      evidence: evidenceFor(priceClaims),
      triggerEvidence: [],
      amountCents: amount,
      unresolvedCondition: priceEvidenceUnresolved,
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

  if (incentiveAmountClaims.length > 0) {
    for (const [incentiveIndex, incentive] of incentiveAmountClaims.entries()) {
      const treatment = incentiveSupportFor(
        incentive,
        incentiveAmountClaims,
        incentiveTreatmentClaims,
        { resolvedOnly: false },
      );
      const eligibility = incentiveSupportFor(
        incentive,
        incentiveAmountClaims,
        incentiveEligibilityClaims,
        { resolvedOnly: false },
      );
      const amount = incentive.amountCents;
      findings.push({
        id: subjectFindingId(
          "finding-documented-incentive",
          incentiveSubject(incentive),
          incentiveIndex,
        ),
        category: "documented",
        severity: "material",
        title:
          amount === undefined
            ? `${incentive.label} is documented`
            : `${formatCurrency(amount)} ${incentive.label} documented`,
        detail:
          "The supplied evidence states this incentive and any subject-matched price treatment or eligibility currently documented for it.",
        evidence: evidenceFor([
          incentive,
          ...(treatment ? [treatment] : []),
          ...(eligibility ? [eligibility] : []),
        ]),
        triggerEvidence: [],
        amountCents: amount,
        unresolvedCondition: false,
      });
    }
  } else if (incentiveClaims.length > 0) {
    findings.push({
      id: "finding-documented-incentive",
      category: "documented",
      severity: "material",
      title: "Incentive treatment is documented",
      detail:
        "The supplied evidence states incentive treatment or eligibility without a separate incentive amount.",
      evidence: evidenceFor(incentiveClaims),
      triggerEvidence: [],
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

  for (const [
    serviceContractIndex,
    serviceContract,
  ] of serviceContractClaims.entries()) {
    findings.push({
      id: subjectFindingId(
        "finding-documented-service-contract",
        productSubject(serviceContract),
        serviceContractIndex,
      ),
      category: "documented",
      severity: "material",
      title: `${formatCurrency(serviceContract.amountCents ?? 0)} ${serviceContract.label} is now itemized`,
      detail:
        "The later response identifies a previously unexplained amount as a service contract. This documents the amount; it does not establish that the product is acceptable or optional.",
      evidence: evidenceFor([serviceContract]),
      triggerEvidence: [],
      amountCents: serviceContract.amountCents,
      unresolvedCondition: false,
    });
  }

  findings.push(...buildChangedFindings(historicalClaims));

  const explicitConditionalClaims = latestSemanticClaims(claims).filter(
    (claim) =>
      claim.condition !== undefined &&
      !["monthly_payment", "dealer_product", "service_contract"].includes(
        claim.field,
      ),
  );
  for (const claim of explicitConditionalClaims) {
    const key = semanticClaimKey(claim)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    findings.push({
      id: `finding-conditional-${key}`.slice(0, 120),
      category: "conditional",
      severity: "material",
      title: `${claim.label} has a stated condition`.slice(0, 140),
      detail: claim.condition!,
      evidence: evidenceFor([claim]),
      triggerEvidence: [],
      amountCents: claim.amountCents,
      unresolvedCondition: claim.unresolved,
    });
  }

  const unresolvedFieldsHandledElsewhere = new Set<EvidenceClaim["field"]>([
    "vehicle_identity",
    "vehicle_reference",
    "selling_price",
    "incentive_eligibility",
    "cash_price_separation",
    "trade_separation",
    "apr",
    "finance_term",
    "product_optionality",
  ]);
  const criticalUnresolvedFields = new Set<EvidenceClaim["field"]>([
    "price_basis",
    "stated_total",
  ]);
  const otherwiseUnresolvedClaims = latestSemanticClaims(claims).filter(
    (claim) =>
      claim.unresolved &&
      claim.condition === undefined &&
      !unresolvedFieldsHandledElsewhere.has(claim.field),
  );
  for (const claim of otherwiseUnresolvedClaims) {
    const key = semanticClaimKey(claim)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    findings.push({
      id: `finding-unresolved-${key}`.slice(0, 120),
      category: "conditional",
      severity: criticalUnresolvedFields.has(claim.field)
        ? "critical"
        : "material",
      title: `${claim.label} remains unresolved`.slice(0, 140),
      detail:
        "The supplied source states this term but leaves its meaning or qualification unresolved.",
      evidence: evidenceFor([claim]),
      triggerEvidence: [],
      amountCents: claim.amountCents,
      unresolvedCondition: true,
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
      detail:
        unexplainedCents > 0
          ? `The stated ${formatCurrency(statedTotalCents)} total exceeds the ${formatCurrency(calculatedTotalCents)} supported line-item total by ${formatCurrency(Math.abs(unexplainedCents))}.`
          : `The ${formatCurrency(calculatedTotalCents)} supported line-item total exceeds the stated ${formatCurrency(statedTotalCents)} total by ${formatCurrency(Math.abs(unexplainedCents))}.`,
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

  for (const [incentiveIndex, incentive] of incentiveAmountClaims.entries()) {
    const eligibility = resolvedIncentiveSupportFor(
      incentive,
      incentiveAmountClaims,
      incentiveEligibilityClaims,
    );
    if (eligibility) continue;
    const unresolvedEligibility = incentiveSupportFor(
      incentive,
      incentiveAmountClaims,
      incentiveEligibilityClaims,
      { resolvedOnly: false },
    );
    findings.push({
      id: subjectFindingId(
        "finding-missing-incentive-eligibility",
        incentiveSubject(incentive),
        incentiveIndex,
      ),
      category: "missing",
      severity: "critical",
      title: `${incentive.label} eligibility is missing`.slice(0, 140),
      detail:
        `${incentive.label} is included, but no supplied source states who qualifies for that specific incentive.`.slice(
          0,
          600,
        ),
      evidence: [],
      triggerEvidence: evidenceFor([
        incentive,
        ...(unresolvedEligibility?.unresolved ? [unresolvedEligibility] : []),
      ]),
      missingReason:
        "No resolved, subject-matched incentive-eligibility field was present in the supplied extractions.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (priceClaims.length > 0 && !cashSeparationClaim) {
    const unresolvedCashSeparation = claimsFor(
      claims,
      "cash_price_separation",
    ).filter((claim) => claim.unresolved);
    findings.push({
      id: "finding-missing-cash-separation",
      category: "missing",
      severity: "critical",
      title: "Cash-price separation is missing",
      detail:
        "The written price does not state whether it is independent of financing terms.",
      evidence: [],
      triggerEvidence: evidenceFor([
        priceClaims[0],
        ...unresolvedCashSeparation,
      ]),
      missingReason:
        "No resolved cash-price-separation field was present in the supplied extractions.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (priceClaims.length > 0 && !tradeSeparationClaim) {
    const unresolvedTradeSeparation = claimsFor(
      claims,
      "trade_separation",
    ).filter((claim) => claim.unresolved);
    findings.push({
      id: "finding-missing-trade-separation",
      category: "missing",
      severity: "critical",
      title: "Trade-in separation is missing",
      detail:
        "The written price does not state whether it is independent of a trade allowance or payoff.",
      evidence: [],
      triggerEvidence: evidenceFor([
        priceClaims[0],
        ...unresolvedTradeSeparation,
      ]),
      missingReason:
        "No resolved trade-separation field was present in the supplied extractions.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (paymentClaim && !aprClaim) {
    const unresolvedAprClaims = claimsFor(claims, "apr").filter(
      (claim) => claim.unresolved,
    );
    findings.push({
      id: "finding-missing-apr",
      category: "missing",
      severity: "material",
      title: "APR is missing from the payment illustration",
      detail: `No supplied source states the annual percentage rate used for the ${formatCurrency(paymentClaim.amountCents ?? 0)} monthly payment.`,
      evidence: [],
      triggerEvidence: evidenceFor([paymentClaim, ...unresolvedAprClaims]),
      missingReason: "APR field was absent from every supplied extraction.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  if (paymentClaim && !termClaim) {
    const unresolvedTermClaims = claimsFor(claims, "finance_term").filter(
      (claim) => claim.unresolved,
    );
    findings.push({
      id: "finding-missing-term",
      category: "missing",
      severity: "material",
      title: "Payment term is missing",
      detail:
        "No supplied source states how many monthly payments are included in the illustration.",
      evidence: [],
      triggerEvidence: evidenceFor([paymentClaim, ...unresolvedTermClaims]),
      missingReason:
        "Finance-term field was absent from every supplied extraction.",
      searchedSourceIds: sourceIds,
      unresolvedCondition: true,
    });
  }

  for (const [productIndex, product] of productClaims.entries()) {
    if (resolvedOptionalityFor(product, productOptionalityClaims)) continue;
    const unresolvedOptionality = unresolvedOptionalityFor(
      product,
      productOptionalityClaims,
    );
    const amount = product.amountCents;
    findings.push({
      id: subjectFindingId(
        "finding-missing-protection-optionality",
        productSubject(product),
        productIndex,
      ),
      category: "missing",
      severity: "material",
      title: `${product.label} optionality is missing`,
      detail: `${amount === undefined ? "The product" : `The ${formatCurrency(amount)} product`} is itemized, but the supplied sources do not say whether it can be removed.`,
      evidence: [],
      triggerEvidence: evidenceFor([
        product,
        ...(unresolvedOptionality ? [unresolvedOptionality] : []),
      ]),
      missingReason:
        "No resolved product-optionality field matched this itemized dealer product in the supplied extractions.",
      searchedSourceIds: sourceIds,
      amountCents: amount,
      unresolvedCondition: true,
    });
  }

  for (const [
    serviceContractIndex,
    serviceContract,
  ] of serviceContractClaims.entries()) {
    if (resolvedOptionalityFor(serviceContract, productOptionalityClaims)) {
      continue;
    }
    const unresolvedOptionality = unresolvedOptionalityFor(
      serviceContract,
      productOptionalityClaims,
    );
    const amount = serviceContract.amountCents;
    findings.push({
      id: subjectFindingId(
        "finding-missing-service-contract-optionality",
        productSubject(serviceContract),
        serviceContractIndex,
      ),
      category: "missing",
      severity: "material",
      title: `${serviceContract.label} optionality is missing`.slice(0, 140),
      detail: `${amount === undefined ? "The service contract" : `The ${formatCurrency(amount)} service contract`} is itemized, but the supplied sources do not say whether it is optional or can be removed.`,
      evidence: [],
      triggerEvidence: evidenceFor([
        serviceContract,
        ...(unresolvedOptionality ? [unresolvedOptionality] : []),
      ]),
      missingReason:
        "No resolved product-optionality field matched this itemized service contract in the supplied extractions.",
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

  const effectiveClaims = latestSemanticClaims(claims);
  const componentClaims = latestArithmeticComponents(claims);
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
    effectiveClaims,
    claims,
    calculatedTotalCents,
    statedTotalCents,
    unexplainedCents,
  );
  const coverageAreas = buildCoverage(effectiveClaims, unexplainedCents);
  const unresolvedConditionCount = findings.filter(
    (finding) => finding.unresolvedCondition,
  ).length;
  const hasResolvedClaim = (...fields: EvidenceClaim["field"][]) =>
    effectiveClaims.some(
      (claim) => fields.includes(claim.field) && !claim.unresolved,
    );
  const hasResolvedStatedTotal = effectiveClaims.some(
    (claim) => claim.arithmeticRole === "stated_total" && !claim.unresolved,
  );
  const effectiveIncentives = claimsFor(effectiveClaims, "incentive");
  const effectiveIncentiveEligibilityClaims = claimsFor(
    effectiveClaims,
    "incentive_eligibility",
  );
  const hasUnresolvedIncentiveEligibility = effectiveIncentives.some(
    (incentive) =>
      !resolvedIncentiveSupportFor(
        incentive,
        effectiveIncentives,
        effectiveIncentiveEligibilityClaims,
      ),
  );

  const criticalBaselineMissing =
    !hasResolvedClaim("vehicle_identity", "vehicle_reference") ||
    !hasResolvedClaim("selling_price") ||
    !hasResolvedStatedTotal ||
    !hasResolvedClaim("price_basis") ||
    !hasResolvedClaim("cash_price_separation") ||
    !hasResolvedClaim("trade_separation") ||
    hasUnresolvedIncentiveEligibility;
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
      ? unexplainedCents > 0
        ? `The stated total contains ${formatCurrency(Math.abs(unexplainedCents))} that is not supported by the supplied line items.`
        : `The supported line items exceed the stated total by ${formatCurrency(Math.abs(unexplainedCents))}.`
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
