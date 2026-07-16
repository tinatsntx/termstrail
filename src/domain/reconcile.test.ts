import { describe, expect, it } from "vitest";

import {
  canonicalDeal,
  canonicalExtractions,
  canonicalSources,
} from "../fixtures/canonical";
import { syntheticEvaluationFixtures } from "../evaluation/fixtures";
import { buildCanonicalDemo } from "../fixtures/canonical-demo";
import { buildClarificationDraft } from "./clarification";
import { validateSnapshotEvidence } from "./evidence";
import { reconcileDeal } from "./reconcile";
import { sourceDocumentSchema, sourceExtractionSchema } from "./schema";

describe("deterministic canonical reconciliation", () => {
  it("derives the required result from schema-valid fixture evidence", async () => {
    const { snapshot, groundTruth } = await buildCanonicalDemo();

    expect(snapshot.calculation.calculatedTotalCents).toBe(
      groundTruth.calculatedTotalCents,
    );
    expect(snapshot.calculation.statedTotalCents).toBe(
      groundTruth.statedTotalCents,
    );
    expect(snapshot.calculation.unexplainedCents).toBe(
      groundTruth.unexplainedCents,
    );
    expect(snapshot.coverage.score).toBe(groundTruth.evidenceCoverage);
    expect(snapshot.status).toBe(groundTruth.status);
    expect(snapshot.unresolvedConditionCount).toBe(
      groundTruth.unresolvedConditionCount,
    );
  });

  it("computes the supported total from signed line items", async () => {
    const { snapshot } = await buildCanonicalDemo();
    const signedTotal = snapshot.calculation.components.reduce(
      (sum, component) => sum + component.signedAmountCents,
      0,
    );

    expect(signedTotal).toBe(3_249_000);
    expect(
      snapshot.calculation.components.find(
        (item) => item.label === "Trade-in allowance",
      ),
    ).toMatchObject({
      polarity: "discount",
      signedAmountCents: -0,
    });
  });

  it("makes the 82 points traceable to the seven vision weights", async () => {
    const { snapshot } = await buildCanonicalDemo();
    expect(
      snapshot.coverage.areas.map(({ key, weight, awarded }) => ({
        key,
        weight,
        awarded,
      })),
    ).toEqual([
      { key: "vehicle_identity", weight: 10, awarded: 10 },
      { key: "selling_price", weight: 15, awarded: 15 },
      { key: "dealer_fees_products", weight: 20, awarded: 10 },
      { key: "government_charges", weight: 15, awarded: 15 },
      { key: "incentives_conditions", weight: 15, awarded: 15 },
      { key: "total_reconciliation", weight: 15, awarded: 11 },
      { key: "financing_trade_cash", weight: 10, awarded: 6 },
    ]);
  });

  it("keeps missing information distinct from positive source evidence", async () => {
    const { snapshot } = await buildCanonicalDemo();
    const missing = snapshot.findings.filter(
      (finding) => finding.category === "missing",
    );

    expect(missing).toHaveLength(3);
    expect(missing.every((finding) => finding.evidence.length === 0)).toBe(
      true,
    );
    expect(missing.every((finding) => finding.triggerEvidence.length > 0)).toBe(
      true,
    );
    expect(
      missing.every((finding) => finding.searchedSourceIds?.length === 3),
    ).toBe(true);
  });

  it("resolves every positive evidence link to an exact committed claim", async () => {
    const { snapshot } = await buildCanonicalDemo();
    const claims = new Map(
      snapshot.evidenceClaims.map((claim) => [claim.id, claim]),
    );

    for (const finding of snapshot.findings) {
      for (const link of finding.evidence) {
        expect(claims.get(link.claimId)).toMatchObject({
          sourceId: link.sourceId,
          locator: link.locator,
          excerpt: link.excerpt,
        });
      }
    }
  });

  it("rejects a claim excerpt that is not present in its source", () => {
    const changedExtractions = structuredClone(canonicalExtractions);
    changedExtractions[1].claims[0].excerpt =
      "Text that is not in the synthetic source";

    expect(() =>
      reconcileDeal(canonicalDeal, canonicalSources, changedExtractions),
    ).toThrow("excerpt is not present");
  });

  it("accepts provider-validated visual excerpts with valid locators", () => {
    const visualSources = canonicalSources.filter(
      (source) => source.kind === "image" || source.kind === "pdf",
    );
    const visualIds = new Set(visualSources.map((source) => source.id));
    const visualExtractions = canonicalExtractions
      .filter((extraction) => visualIds.has(extraction.sourceId))
      .map((extraction) => structuredClone(extraction));
    visualExtractions[0].claims[0].excerpt =
      "A provider-validated excerpt represented by an image locator";

    expect(() =>
      reconcileDeal(canonicalDeal, visualSources, visualExtractions),
    ).not.toThrow();
  });

  it("requires page locators for PDF claims", () => {
    const changedExtractions = structuredClone(canonicalExtractions);
    const pdfExtraction = changedExtractions.find(
      (extraction) => extraction.sourceId === "source-demo-worksheet",
    )!;
    delete pdfExtraction.claims[0].locator.page;

    expect(() =>
      reconcileDeal(canonicalDeal, canonicalSources, changedExtractions),
    ).toThrow("must include a 1-based page number");
  });

  it("returns a not-comparable snapshot for an incomplete quote instead of throwing", () => {
    const incompleteExtractions = structuredClone(canonicalExtractions);
    for (const extraction of incompleteExtractions) {
      extraction.claims = extraction.claims.filter(
        (claim) =>
          ![
            "monthly_payment",
            "due_at_signing",
            "dealer_product",
            "stated_total",
          ].includes(claim.field),
      );
    }

    const snapshot = reconcileDeal(
      canonicalDeal,
      canonicalSources,
      incompleteExtractions,
    );

    expect(snapshot.status).toBe("not_comparable_yet");
    expect(snapshot.calculation.statedTotalCents).toBeNull();
    expect(snapshot.calculation.unexplainedCents).toBeNull();
    expect(
      snapshot.findings.some(
        (finding) => finding.id === "finding-missing-stated-total",
      ),
    ).toBe(true);
  });

  it("uses the latest selling price for current findings while preserving change history", () => {
    const changedSources = structuredClone(canonicalSources);
    const worksheetSource = changedSources.find(
      (source) => source.id === "source-demo-worksheet",
    )!;
    worksheetSource.content = worksheetSource.content.replace(
      "Cash selling price: $28,480",
      "Cash selling price: $27,480",
    );

    const changedExtractions = structuredClone(canonicalExtractions);
    const worksheetExtraction = changedExtractions.find(
      (extraction) => extraction.sourceId === "source-demo-worksheet",
    )!;
    const revisedPrice = worksheetExtraction.claims.find(
      (claim) => claim.id === "claim-worksheet-price",
    )!;
    revisedPrice.label = "Revised cash selling price";
    revisedPrice.value = "$27,480";
    revisedPrice.amountCents = 2_748_000;
    revisedPrice.excerpt = "Cash selling price: $27,480";

    const snapshot = reconcileDeal(
      canonicalDeal,
      changedSources,
      changedExtractions,
      { snapshotId: "snapshot-revised-selling-price" },
    );
    const documented = snapshot.findings.find(
      (finding) => finding.id === "finding-documented-price",
    );
    const changed = snapshot.findings.find(
      (finding) => finding.id === "finding-changed-selling-price",
    );

    expect(snapshot.calculation.components[0]).toMatchObject({
      claimId: "claim-worksheet-price",
      amountCents: 2_748_000,
    });
    expect(documented).toMatchObject({
      amountCents: 2_748_000,
      title: "$27,480 cash selling price",
    });
    expect(documented?.evidence.map((link) => link.claimId)).toEqual([
      "claim-worksheet-price",
    ]);
    expect(changed?.evidence.map((link) => link.claimId)).toEqual([
      "claim-ad-price",
      "claim-worksheet-price",
    ]);
  });

  it("uses the latest incentive in current evidence while preserving its prior value", () => {
    const response = sourceDocumentSchema.parse({
      id: "source-revised-incentive",
      name: "revised-incentive.txt",
      kind: "response",
      mimeType: "text/plain",
      locatorLabel: "Later response",
      content: "The revised Meridian Customer Bonus is $1,000.",
      synthetic: true,
    });
    const extraction = sourceExtractionSchema.parse({
      sourceId: response.id,
      providerMode: "mock",
      model: "termstrail-mock-v1",
      promptVersion: "offline-fixture-v1",
      schemaVersion: "1.0.0",
      claims: [
        {
          id: "claim-response-revised-incentive",
          sourceId: response.id,
          field: "incentive",
          label: "Revised Meridian Customer Bonus",
          value: "$1,000",
          amountCents: 100_000,
          polarity: "discount",
          arithmeticRole: "included",
          locator: { label: "Later response" },
          excerpt: "The revised Meridian Customer Bonus is $1,000.",
          confidence: 0.99,
          unresolved: false,
        },
      ],
      clarificationPoints: [],
    });

    const snapshot = reconcileDeal(
      canonicalDeal,
      [...canonicalSources, response],
      [...canonicalExtractions, extraction],
      { snapshotId: "snapshot-revised-incentive" },
    );
    const documented = snapshot.findings.find(
      (finding) => finding.id === "finding-documented-incentive",
    );
    const changed = snapshot.findings.find(
      (finding) =>
        finding.id === "finding-changed-incentive-meridian-customer-bonus",
    );

    expect(documented).toMatchObject({
      amountCents: 100_000,
      title: "$1,000 Revised Meridian Customer Bonus documented",
    });
    expect(documented?.evidence.map((link) => link.claimId)).toContain(
      "claim-response-revised-incentive",
    );
    expect(documented?.evidence.map((link) => link.claimId)).not.toContain(
      "claim-message-incentive",
    );
    expect(changed?.evidence.map((link) => link.claimId)).toEqual([
      "claim-message-incentive",
      "claim-response-revised-incentive",
    ]);
  });

  it("creates a distinct optionality question for every dealer product", () => {
    const changedSources = structuredClone(canonicalSources);
    const worksheetSource = changedSources.find(
      (source) => source.id === "source-demo-worksheet",
    )!;
    worksheetSource.content += "\nFictional Ceramic Coating: $995";

    const changedExtractions = structuredClone(canonicalExtractions);
    const worksheetExtraction = changedExtractions.find(
      (extraction) => extraction.sourceId === "source-demo-worksheet",
    )!;
    worksheetExtraction.claims.push({
      id: "claim-worksheet-ceramic-coating",
      sourceId: "source-demo-worksheet",
      field: "dealer_product",
      label: "Fictional Ceramic Coating",
      value: "$995",
      amountCents: 99_500,
      polarity: "charge",
      arithmeticRole: "component_charge",
      locator: { label: "Worksheet line item", page: 1 },
      excerpt: "Fictional Ceramic Coating: $995",
      confidence: 0.99,
      unresolved: false,
    });

    const snapshot = reconcileDeal(
      canonicalDeal,
      changedSources,
      changedExtractions,
      { snapshotId: "snapshot-two-products" },
    );
    const missingProducts = snapshot.findings.filter((finding) =>
      finding.id.startsWith("finding-missing-protection-optionality"),
    );
    const clarification = buildClarificationDraft(snapshot, {
      id: "draft-two-products",
    });

    expect(missingProducts.map((finding) => finding.id)).toEqual([
      "finding-missing-protection-optionality",
      "finding-missing-protection-optionality-fictional-ceramic-coating",
    ]);
    expect(
      missingProducts.map((finding) => finding.triggerEvidence[0]?.claimId),
    ).toEqual([
      "claim-worksheet-protection",
      "claim-worksheet-ceramic-coating",
    ]);
    expect(clarification.message).toContain("Ridgeway Protection Package");
    expect(clarification.message).toContain("Fictional Ceramic Coating");

    worksheetSource.content +=
      "\nRidgeway Protection Package is optional and removable.";
    worksheetExtraction.claims.push({
      id: "claim-worksheet-protection-optionality",
      sourceId: "source-demo-worksheet",
      field: "product_optionality",
      label: "Ridgeway Protection Package optionality",
      value: "Optional and removable",
      polarity: "neutral",
      arithmeticRole: "informational",
      locator: { label: "Worksheet note", page: 1 },
      excerpt: "Ridgeway Protection Package is optional and removable.",
      confidence: 0.99,
      unresolved: false,
    });
    const partiallyResolved = reconcileDeal(
      canonicalDeal,
      changedSources,
      changedExtractions,
      { snapshotId: "snapshot-two-products-partially-resolved" },
    );
    expect(
      partiallyResolved.findings
        .filter((finding) =>
          finding.id.startsWith("finding-missing-protection-optionality"),
        )
        .map((finding) => finding.id),
    ).toEqual([
      "finding-missing-protection-optionality-fictional-ceramic-coating",
    ]);
  });

  it("requires subject-matched eligibility for every listed incentive", () => {
    const changedSources = structuredClone(canonicalSources);
    const messageSource = changedSources.find(
      (source) => source.id === "source-demo-message",
    )!;
    messageSource.content +=
      "\nA $750 First Responder Bonus is included in the selling price.";

    const changedExtractions = structuredClone(canonicalExtractions);
    const messageExtraction = changedExtractions.find(
      (extraction) => extraction.sourceId === "source-demo-message",
    )!;
    const treatment = messageExtraction.claims.find(
      (claim) => claim.field === "incentive_treatment",
    )!;
    const eligibility = messageExtraction.claims.find(
      (claim) => claim.field === "incentive_eligibility",
    )!;
    treatment.label = "Meridian Customer Bonus treatment";
    eligibility.label = "Meridian Customer Bonus eligibility";
    messageExtraction.claims.push(
      {
        id: "claim-message-first-responder-bonus",
        sourceId: "source-demo-message",
        field: "incentive",
        label: "First Responder Bonus",
        value: "$750",
        amountCents: 75_000,
        polarity: "discount",
        arithmeticRole: "included",
        locator: { label: "Message body, added line" },
        excerpt:
          "A $750 First Responder Bonus is included in the selling price.",
        confidence: 0.99,
        unresolved: false,
      },
      {
        id: "claim-message-first-responder-treatment",
        sourceId: "source-demo-message",
        field: "incentive_treatment",
        label: "First Responder Bonus treatment",
        value: "Included in the stated selling price",
        polarity: "neutral",
        arithmeticRole: "included",
        locator: { label: "Message body, added line" },
        excerpt:
          "A $750 First Responder Bonus is included in the selling price.",
        confidence: 0.99,
        unresolved: false,
      },
    );

    const snapshot = reconcileDeal(
      canonicalDeal,
      changedSources,
      changedExtractions,
      { snapshotId: "snapshot-two-incentives" },
    );
    const missingEligibility = snapshot.findings.filter((finding) =>
      finding.id.startsWith("finding-missing-incentive-eligibility"),
    );
    const incentiveCoverage = snapshot.coverage.areas.find(
      (area) => area.key === "incentives_conditions",
    );
    const clarification = buildClarificationDraft(snapshot, {
      id: "draft-two-incentives",
    });

    expect(incentiveCoverage?.awarded).toBe(10);
    expect(missingEligibility).toHaveLength(1);
    expect(missingEligibility[0]).toMatchObject({
      id: "finding-missing-incentive-eligibility-first-responder-bonus",
      title: "First Responder Bonus eligibility is missing",
    });
    expect(snapshot.status).toBe("not_comparable_yet");
    expect(clarification.message).toContain("First Responder Bonus");
  });

  it("matches generic incentive names exactly without reusing support", () => {
    const fixture = syntheticEvaluationFixtures.find(
      (candidate) => candidate.id === "complete-quote",
    )!;
    const sources = structuredClone(fixture.sources);
    const extractions = structuredClone(fixture.extractions);
    const source = sources[0];
    const extraction = extractions[0];
    const amountTemplate = extraction.claims.find(
      (claim) => claim.field === "incentive",
    )!;
    const treatmentTemplate = extraction.claims.find(
      (claim) => claim.field === "incentive_treatment",
    )!;
    const eligibilityTemplate = extraction.claims.find(
      (claim) => claim.field === "incentive_eligibility",
    )!;
    extraction.claims = extraction.claims.filter(
      (claim) =>
        !["incentive", "incentive_treatment", "incentive_eligibility"].includes(
          claim.field,
        ),
    );
    const lines = [
      "Customer Bonus: $500",
      "Customer Bonus treatment: included in cash price",
      "Customer Bonus eligibility: every retail buyer",
      "Retail Rebate: $750",
      "Retail Rebate treatment: included in cash price",
      "Retail Rebate eligibility: every retail buyer",
    ];
    source.content += `\n${lines.join("\n")}`;
    extraction.claims.push(
      {
        ...amountTemplate,
        id: "claim-customer-bonus",
        label: "Customer Bonus",
        value: "$500",
        amountCents: 50_000,
        excerpt: lines[0],
      },
      {
        ...treatmentTemplate,
        id: "claim-customer-bonus-treatment",
        label: "Customer Bonus treatment",
        excerpt: lines[1],
      },
      {
        ...eligibilityTemplate,
        id: "claim-customer-bonus-eligibility",
        label: "Customer Bonus eligibility",
        excerpt: lines[2],
      },
      {
        ...amountTemplate,
        id: "claim-retail-rebate",
        label: "Retail Rebate",
        value: "$750",
        amountCents: 75_000,
        excerpt: lines[3],
      },
      {
        ...treatmentTemplate,
        id: "claim-retail-rebate-treatment",
        label: "Retail Rebate treatment",
        excerpt: lines[4],
      },
      {
        ...eligibilityTemplate,
        id: "claim-retail-rebate-eligibility",
        label: "Retail Rebate eligibility",
        excerpt: lines[5],
      },
    );

    const snapshot = reconcileDeal(fixture.metadata, sources, extractions, {
      snapshotId: "snapshot-generic-incentive-names",
    });
    const incentiveCoverage = snapshot.coverage.areas.find(
      (area) => area.key === "incentives_conditions",
    );
    const documented = snapshot.findings.filter((finding) =>
      finding.id.startsWith("finding-documented-incentive"),
    );

    expect(incentiveCoverage?.awarded).toBe(15);
    expect(
      snapshot.findings.filter((finding) =>
        finding.id.startsWith("finding-missing-incentive-eligibility"),
      ),
    ).toHaveLength(0);
    expect(documented[0].evidence.map((link) => link.claimId)).toEqual([
      "claim-customer-bonus",
      "claim-customer-bonus-treatment",
      "claim-customer-bonus-eligibility",
    ]);
    expect(documented[1].evidence.map((link) => link.claimId)).toEqual([
      "claim-retail-rebate",
      "claim-retail-rebate-treatment",
      "claim-retail-rebate-eligibility",
    ]);
  });

  it("does not let shared words satisfy two incentive subjects", () => {
    const fixture = syntheticEvaluationFixtures.find(
      (candidate) => candidate.id === "complete-quote",
    )!;
    const sources = structuredClone(fixture.sources);
    const extractions = structuredClone(fixture.extractions);
    const source = sources[0];
    const extraction = extractions[0];
    const amountTemplate = extraction.claims.find(
      (claim) => claim.field === "incentive",
    )!;
    const treatmentTemplate = extraction.claims.find(
      (claim) => claim.field === "incentive_treatment",
    )!;
    const eligibilityTemplate = extraction.claims.find(
      (claim) => claim.field === "incentive_eligibility",
    )!;
    extraction.claims = extraction.claims.filter(
      (claim) =>
        !["incentive", "incentive_treatment", "incentive_eligibility"].includes(
          claim.field,
        ),
    );
    const lines = [
      "First Responder Bonus: $500",
      "First Responder Bonus treatment: included in cash price",
      "First Time Buyer Bonus: $750",
      "First Time Buyer Bonus treatment: included in cash price",
      "First Time Buyer Bonus eligibility: qualifying first-time buyers",
    ];
    source.content += `\n${lines.join("\n")}`;
    extraction.claims.push(
      {
        ...amountTemplate,
        id: "claim-first-responder-bonus",
        label: "First Responder Bonus",
        value: "$500",
        amountCents: 50_000,
        excerpt: lines[0],
      },
      {
        ...treatmentTemplate,
        id: "claim-first-responder-treatment",
        label: "First Responder Bonus treatment",
        excerpt: lines[1],
      },
      {
        ...amountTemplate,
        id: "claim-first-time-buyer-bonus",
        label: "First Time Buyer Bonus",
        value: "$750",
        amountCents: 75_000,
        excerpt: lines[2],
      },
      {
        ...treatmentTemplate,
        id: "claim-first-time-buyer-treatment",
        label: "First Time Buyer Bonus treatment",
        excerpt: lines[3],
      },
      {
        ...eligibilityTemplate,
        id: "claim-first-time-buyer-eligibility",
        label: "First Time Buyer Bonus eligibility",
        excerpt: lines[4],
      },
    );

    const snapshot = reconcileDeal(fixture.metadata, sources, extractions, {
      snapshotId: "snapshot-ambiguous-incentive-words",
    });
    const missingEligibility = snapshot.findings.filter((finding) =>
      finding.id.startsWith("finding-missing-incentive-eligibility"),
    );
    const incentiveCoverage = snapshot.coverage.areas.find(
      (area) => area.key === "incentives_conditions",
    );

    expect(incentiveCoverage?.awarded).toBe(10);
    expect(missingEligibility).toHaveLength(1);
    expect(missingEligibility[0].title).toBe(
      "First Responder Bonus eligibility is missing",
    );
    expect(snapshot.status).toBe("not_comparable_yet");
  });

  it("describes a negative discrepancy in the correct direction", () => {
    const changedExtractions = structuredClone(canonicalExtractions);
    const worksheet = changedExtractions.find(
      (extraction) => extraction.sourceId === "source-demo-worksheet",
    )!;
    const total = worksheet.claims.find(
      (claim) => claim.arithmeticRole === "stated_total",
    )!;
    total.value = "$30,000";
    total.amountCents = 3_000_000;
    total.excerpt = "Amount due / out-the-door total: $30,000";
    const changedSources = structuredClone(canonicalSources);
    const worksheetSource = changedSources.find(
      (source) => source.id === "source-demo-worksheet",
    )!;
    worksheetSource.content = worksheetSource.content.replace(
      "Amount due / out-the-door total: $34,710",
      "Amount due / out-the-door total: $30,000",
    );

    const snapshot = reconcileDeal(
      canonicalDeal,
      changedSources,
      changedExtractions,
      { snapshotId: "snapshot-negative-gap" },
    );
    const gap = snapshot.findings.find(
      (finding) => finding.id === "finding-unexplained-total",
    )!;

    expect(snapshot.calculation.unexplainedCents).toBe(-249_000);
    expect(gap.detail).toContain(
      "supported line-item total exceeds the stated $30,000 total",
    );
    expect(snapshot.statusReason).toContain(
      "supported line items exceed the stated total",
    );
  });

  it("treats any supplied incentive without resolved eligibility as not comparable", () => {
    const changedExtractions = structuredClone(canonicalExtractions);
    for (const extraction of changedExtractions) {
      extraction.claims = extraction.claims.filter(
        (claim) => claim.field !== "incentive_eligibility",
      );
      for (const claim of extraction.claims) {
        if (claim.field === "incentive") claim.unresolved = true;
      }
    }

    const snapshot = reconcileDeal(
      canonicalDeal,
      canonicalSources,
      changedExtractions,
      { snapshotId: "snapshot-unresolved-incentive" },
    );

    expect(snapshot.status).toBe("not_comparable_yet");
    expect(
      snapshot.findings.some(
        (finding) => finding.id === "finding-missing-incentive-eligibility",
      ),
    ).toBe(true);
  });

  it("surfaces an explicit incentive condition as evidence-linked", () => {
    const changedExtractions = structuredClone(canonicalExtractions);
    const incentive = changedExtractions
      .flatMap((extraction) => extraction.claims)
      .find((claim) => claim.field === "incentive")!;
    incentive.condition = "Available only with fictional captive financing.";

    const snapshot = reconcileDeal(
      canonicalDeal,
      canonicalSources,
      changedExtractions,
      { snapshotId: "snapshot-conditional-incentive" },
    );
    const conditional = snapshot.findings.find((finding) =>
      finding.id.startsWith("finding-conditional-incentive"),
    );

    expect(conditional).toMatchObject({
      category: "conditional",
      detail: "Available only with fictional captive financing.",
      unresolvedCondition: false,
    });
    expect(conditional?.evidence[0]?.claimId).toBe(incentive.id);
  });

  it.each([
    ["vehicle identity", ["vehicle_identity", "vehicle_reference"]],
    ["selling price", ["selling_price"]],
    ["price basis", ["price_basis"]],
    ["stated total", ["stated_total"]],
    ["cash-price separation", ["cash_price_separation"]],
    ["trade separation", ["trade_separation"]],
    ["incentive eligibility", ["incentive_eligibility"]],
  ] as const)(
    "keeps the quote not comparable when critical %s claims are unresolved",
    (_label, fields) => {
      const changedExtractions = structuredClone(canonicalExtractions);
      for (const extraction of changedExtractions) {
        for (const claim of extraction.claims) {
          if ((fields as readonly string[]).includes(claim.field)) {
            claim.unresolved = true;
          }
        }
      }

      const snapshot = reconcileDeal(
        canonicalDeal,
        canonicalSources,
        changedExtractions,
      );
      const unresolvedClaimIds = new Set(
        snapshot.evidenceClaims
          .filter(
            (claim) =>
              (fields as readonly string[]).includes(claim.field) &&
              claim.unresolved,
          )
          .map((claim) => claim.id),
      );
      const actionable = snapshot.findings.filter(
        (finding) => finding.unresolvedCondition,
      );
      const clarification = buildClarificationDraft(snapshot, {
        id: `draft-unresolved-${_label.replace(/\s+/g, "-")}`,
      });

      expect(snapshot.status).toBe("not_comparable_yet");
      expect(snapshot.statusReason).toContain("critical baseline term");
      expect(snapshot.unresolvedConditionCount).toBeGreaterThan(0);
      expect(
        actionable.some((finding) =>
          [...finding.evidence, ...finding.triggerEvidence].some((link) =>
            unresolvedClaimIds.has(link.claimId),
          ),
        ),
      ).toBe(true);
      expect(clarification.message).not.toContain(
        "no unresolved clarification question",
      );
    },
  );

  it("keeps separately named tax lines in the supported arithmetic", () => {
    const fixture = syntheticEvaluationFixtures.find(
      (candidate) => candidate.id === "complete-quote",
    )!;
    const sources = structuredClone(fixture.sources);
    const extractions = structuredClone(fixture.extractions);
    const source = sources[0];
    const extraction = extractions[0];
    const originalTaxIndex = extraction.claims.findIndex(
      (claim) => claim.field === "tax",
    );
    const originalTax = extraction.claims[originalTaxIndex];
    source.content += "\nState sales tax: $1,000\nCounty sales tax: $600";
    extraction.claims.splice(
      originalTaxIndex,
      1,
      {
        ...originalTax,
        id: "claim-eval-complete-state-tax",
        label: "State sales tax",
        value: "$1,000",
        amountCents: 100_000,
        excerpt: "State sales tax: $1,000",
      },
      {
        ...originalTax,
        id: "claim-eval-complete-county-tax",
        label: "County sales tax",
        value: "$600",
        amountCents: 60_000,
        excerpt: "County sales tax: $600",
      },
    );

    const snapshot = reconcileDeal(fixture.metadata, sources, extractions, {
      snapshotId: "snapshot-separate-tax-lines",
    });

    expect(snapshot.calculation.calculatedTotalCents).toBe(2_840_000);
    expect(snapshot.calculation.unexplainedCents).toBe(0);
    expect(
      snapshot.calculation.components
        .filter((component) => component.label.includes("sales tax"))
        .map((component) => component.amountCents),
    ).toEqual([100_000, 60_000]);
    expect(
      snapshot.findings.some((finding) =>
        finding.id.startsWith("finding-changed-tax"),
      ),
    ).toBe(false);
  });

  it("rejects missing-information provenance that names a source outside the trail", async () => {
    const { snapshot } = await buildCanonicalDemo();
    const changed = structuredClone(snapshot);
    const missing = changed.findings.find(
      (finding) => finding.category === "missing",
    )!;
    missing.searchedSourceIds = ["source-not-in-trail"];

    expect(validateSnapshotEvidence(changed)).toContain(
      `Finding ${missing.id} claims it searched unknown source source-not-in-trail.`,
    );
  });
});
