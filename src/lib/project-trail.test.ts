import { describe, expect, it } from "vitest";

import {
  canonicalDeal,
  canonicalExtractions,
  canonicalSources,
} from "../fixtures/canonical";
import {
  canonicalResponseExtraction,
  canonicalResponseSource,
} from "../fixtures/canonical-response";
import { projectTrail, projectTrailRevision } from "./project-trail";

describe("trail projection", () => {
  it("projects the canonical evidence into the deterministic result", () => {
    const projected = projectTrail(
      canonicalDeal,
      canonicalSources,
      canonicalExtractions,
      { snapshotId: "snapshot-project-test", draftId: "draft-project-test" },
    );

    expect(projected.snapshot.coverage.score).toBe(82);
    expect(projected.snapshot.calculation.unexplainedCents).toBe(222_000);
    expect(projected.clarificationDraft.deliveryState).toBe("not_sent");
  });

  it("projects a later response without mutating the earlier trail", () => {
    const sources = [...canonicalSources, canonicalResponseSource];
    const extractions = [...canonicalExtractions, canonicalResponseExtraction];
    const projected = projectTrailRevision(
      canonicalDeal,
      sources,
      extractions,
      canonicalSources.length,
      {
        previousSnapshotId: "snapshot-project-before",
        currentSnapshotId: "snapshot-project-after",
        draftId: "draft-project-after",
      },
    );

    expect(projected.previousSnapshot.coverage.score).toBe(82);
    expect(projected.previousSnapshot.calculation.unexplainedCents).toBe(
      222_000,
    );
    expect(projected.snapshot.coverage.score).toBe(93);
    expect(projected.snapshot.calculation.unexplainedCents).toBe(0);
    expect(projected.revision.addedSourceIds).toEqual([
      canonicalResponseSource.id,
    ]);
  });
});
