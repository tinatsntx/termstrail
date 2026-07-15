import { describe, expect, it } from "vitest";

import {
  canonicalDeal,
  canonicalExtractions,
  canonicalSources,
} from "../fixtures/canonical";
import { buildCanonicalDemo } from "../fixtures/canonical-demo";
import { validateSnapshotEvidence } from "./evidence";
import { reconcileDeal } from "./reconcile";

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
    changedExtractions[0].claims[0].excerpt =
      "Text that is not in the synthetic source";

    expect(() =>
      reconcileDeal(canonicalDeal, canonicalSources, changedExtractions),
    ).toThrow("excerpt is not present");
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

      expect(snapshot.status).toBe("not_comparable_yet");
      expect(snapshot.statusReason).toContain("critical baseline term");
    },
  );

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
