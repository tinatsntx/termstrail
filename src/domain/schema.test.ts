import { describe, expect, it } from "vitest";

import { canonicalExtractions, canonicalSources } from "../fixtures/canonical";
import { buildCanonicalDemo } from "../fixtures/canonical-demo";
import {
  clarificationDraftSchema,
  dealSnapshotSchema,
  evidenceClaimSchema,
  findingSchema,
  sourceExtractionSchema,
  trailRevisionSchema,
} from "./schema";

describe("TermsTrail structured data contract", () => {
  it("validates the six required structured types", async () => {
    const demo = await buildCanonicalDemo();
    const firstClaim = canonicalExtractions[0].claims[0];
    const firstFinding = demo.snapshot.findings[0];

    expect(sourceExtractionSchema.parse(canonicalExtractions[0])).toBeDefined();
    expect(evidenceClaimSchema.parse(firstClaim)).toBeDefined();
    expect(dealSnapshotSchema.parse(demo.snapshot)).toBeDefined();
    expect(findingSchema.parse(firstFinding)).toBeDefined();
    expect(
      clarificationDraftSchema.parse(demo.clarificationDraft),
    ).toBeDefined();
    expect(
      trailRevisionSchema.parse({
        id: "revision-schema-example",
        previousSnapshotId: demo.snapshot.id,
        currentSnapshotId: "snapshot-revised-demo",
        addedSourceIds: ["source-demo-response"],
        resolvedFindingIds: [],
        newFindingIds: [],
        changedFindingIds: [],
        stillUnresolvedFindingIds: demo.snapshot.findings
          .filter((finding) => finding.unresolvedCondition)
          .map((finding) => finding.id),
      }),
    ).toBeDefined();
  });

  it("validates all committed sources and fixture extractions", () => {
    expect(canonicalSources).toHaveLength(3);
    expect(canonicalExtractions).toHaveLength(3);
    expect(
      canonicalExtractions.every(
        (extraction) => extraction.providerMode === "mock",
      ),
    ).toBe(true);
  });

  it("rejects arithmetic cents that contradict the normalized currency value", () => {
    const contradictory = {
      ...canonicalExtractions[2].claims.find(
        (claim) => claim.id === "claim-worksheet-price",
      )!,
      amountCents: 2_848_001,
    };

    expect(evidenceClaimSchema.safeParse(contradictory).success).toBe(false);
  });
});
