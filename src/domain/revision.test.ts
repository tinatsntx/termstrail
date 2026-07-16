import { describe, expect, it, vi } from "vitest";

import {
  canonicalDeal,
  canonicalExtractions,
  canonicalSources,
} from "../fixtures/canonical";
import {
  buildCanonicalDemo,
  buildCanonicalResponseDemo,
} from "../fixtures/canonical-demo";
import { canonicalResponseExtraction } from "../fixtures/canonical-response";
import { MockExtractionProvider } from "../providers/mock-provider";
import { sourceDocumentSchema, sourceExtractionSchema } from "./schema";
import { reconcileDeal } from "./reconcile";
import { buildTrailRevision } from "./revision";

describe("deterministic response revision", () => {
  it("reconciles the later response into the exact canonical result", async () => {
    const demo = await buildCanonicalDemo();
    const { snapshot, groundTruth } = demo.response;

    expect(snapshot.calculation).toMatchObject({
      calculatedTotalCents: groundTruth.calculatedTotalCents,
      statedTotalCents: groundTruth.statedTotalCents,
      unexplainedCents: groundTruth.unexplainedCents,
    });
    expect(snapshot.coverage.score).toBe(groundTruth.evidenceCoverage);
    expect(snapshot.status).toBe(groundTruth.status);
    expect(snapshot.unresolvedConditionCount).toBe(
      groundTruth.unresolvedConditionCount,
    );
    expect(
      snapshot.coverage.areas.map(({ key, awarded }) => ({ key, awarded })),
    ).toEqual([
      { key: "vehicle_identity", awarded: 10 },
      { key: "selling_price", awarded: 15 },
      { key: "dealer_fees_products", awarded: 15 },
      { key: "government_charges", awarded: 15 },
      { key: "incentives_conditions", awarded: 15 },
      { key: "total_reconciliation", awarded: 15 },
      { key: "financing_trade_cash", awarded: 8 },
    ]);
  });

  it("classifies resolved, new, changed, and still-unresolved findings", async () => {
    const { snapshot, response } = await buildCanonicalDemo();

    expect(response.revision).toEqual({
      id: "revision-demo-response",
      previousSnapshotId: "snapshot-initial-demo",
      currentSnapshotId: "snapshot-revised-demo",
      addedSourceIds: ["source-demo-response"],
      resolvedFindingIds: [
        "finding-unexplained-total",
        "finding-missing-term",
        "finding-missing-protection-optionality",
      ],
      newFindingIds: [
        "finding-documented-service-contract",
        "finding-missing-service-contract-optionality",
      ],
      changedFindingIds: ["finding-changed-monthly-payment"],
      stillUnresolvedFindingIds: ["finding-missing-apr"],
    });

    const changed = response.snapshot.findings.find(
      (finding) => finding.id === "finding-changed-monthly-payment",
    );
    expect(changed?.evidence.map((link) => link.claimId)).toEqual([
      "claim-ad-payment",
      "claim-response-payment",
    ]);

    const serviceOptionality = response.snapshot.findings.find(
      (finding) =>
        finding.id === "finding-missing-service-contract-optionality",
    );
    expect(serviceOptionality).toMatchObject({
      evidence: [],
      searchedSourceIds: response.snapshot.sourceIds,
      unresolvedCondition: true,
    });
    expect(
      serviceOptionality?.triggerEvidence.map((link) => link.claimId),
    ).toEqual(["claim-response-service-contract"]);
    expect(snapshot.evidenceClaims).toEqual(
      response.snapshot.evidenceClaims.slice(0, snapshot.evidenceClaims.length),
    );
  });

  it("extracts only the newly added response and reuses prior extractions", async () => {
    const previousSnapshot = reconcileDeal(
      canonicalDeal,
      canonicalSources,
      canonicalExtractions,
    );
    const provider = new MockExtractionProvider([canonicalResponseExtraction]);
    const extract = vi.spyOn(provider, "extract");

    await buildCanonicalResponseDemo({
      previousSnapshot,
      previousSources: canonicalSources,
      previousExtractions: canonicalExtractions,
      provider,
    });

    expect(extract).toHaveBeenCalledTimes(1);
    expect(extract).toHaveBeenCalledWith({
      source: expect.objectContaining({ id: "source-demo-response" }),
    });
  });

  it("rejects a revision that alters earlier evidence", async () => {
    const { snapshot, response } = await buildCanonicalDemo();
    const changed = structuredClone(response.snapshot);
    changed.evidenceClaims[0].value = "Altered value";

    expect(() => buildTrailRevision(snapshot, changed)).toThrow(
      "cannot remove or alter earlier evidence claim",
    );
  });

  it("replaces a fully restated worksheet instead of double-counting it", () => {
    const worksheet = canonicalSources.find(
      (source) => source.id === "source-demo-worksheet",
    )!;
    const worksheetExtraction = canonicalExtractions.find(
      (extraction) => extraction.sourceId === worksheet.id,
    )!;
    const restatement = sourceDocumentSchema.parse({
      ...worksheet,
      id: "source-restated-worksheet",
      name: "restated-worksheet.txt",
      kind: "response",
      mimeType: "text/plain",
      locatorLabel: "Later restatement",
    });
    const restatedExtraction = sourceExtractionSchema.parse({
      ...worksheetExtraction,
      sourceId: restatement.id,
      claims: worksheetExtraction.claims.map((claim) => ({
        ...claim,
        id: `${claim.id}-restated`,
        sourceId: restatement.id,
        locator: { label: "Later restatement" },
      })),
    });

    const snapshot = reconcileDeal(
      canonicalDeal,
      [...canonicalSources, restatement],
      [...canonicalExtractions, restatedExtraction],
      { snapshotId: "snapshot-restated-worksheet" },
    );

    expect(snapshot.calculation.calculatedTotalCents).toBe(3_249_000);
    expect(snapshot.calculation.unexplainedCents).toBe(222_000);
    expect(
      snapshot.findings.filter((finding) => finding.category === "changed"),
    ).toHaveLength(0);
  });

  it("supersedes and reports a changed material component", () => {
    const response = sourceDocumentSchema.parse({
      id: "source-changed-fee",
      name: "changed-fee.txt",
      kind: "response",
      mimeType: "text/plain",
      locatorLabel: "Later response",
      content: "Dealer documentation fee: $595",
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
          id: "claim-changed-dealer-fee",
          sourceId: response.id,
          field: "dealer_fee",
          label: "Dealer documentation fee",
          value: "$595",
          amountCents: 59_500,
          polarity: "charge",
          arithmeticRole: "component_charge",
          locator: { label: "Later response" },
          excerpt: "Dealer documentation fee: $595",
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
      { snapshotId: "snapshot-changed-fee" },
    );

    expect(snapshot.calculation.calculatedTotalCents).toBe(3_259_000);
    expect(
      snapshot.findings.find(
        (finding) =>
          finding.id === "finding-changed-dealer-fee-dealer-documentation-fee",
      ),
    ).toMatchObject({
      category: "changed",
      title: "Dealer documentation fee changed from $495 to $595",
    });
  });
});
