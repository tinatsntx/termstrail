import { buildClarificationDraft } from "../domain/clarification";
import { reconcileDeal, type DealMetadata } from "../domain/reconcile";
import { buildTrailRevision } from "../domain/revision";
import type {
  ClarificationDraft,
  DealSnapshot,
  SourceDocument,
  SourceExtraction,
  TrailRevision,
} from "../domain/schema";

export interface ProjectedTrail {
  snapshot: DealSnapshot;
  clarificationDraft: ClarificationDraft;
}

export interface ProjectedTrailRevision extends ProjectedTrail {
  previousSnapshot: DealSnapshot;
  revision: TrailRevision;
}

export function projectTrail(
  metadata: DealMetadata,
  sources: SourceDocument[],
  extractions: SourceExtraction[],
  options: { snapshotId: string; draftId: string },
): ProjectedTrail {
  const snapshot = reconcileDeal(metadata, sources, extractions, {
    snapshotId: options.snapshotId,
  });
  return {
    snapshot,
    clarificationDraft: buildClarificationDraft(snapshot, {
      id: options.draftId,
    }),
  };
}

export function projectTrailRevision(
  metadata: DealMetadata,
  sources: SourceDocument[],
  extractions: SourceExtraction[],
  previousSourceCount: number,
  options: {
    previousSnapshotId: string;
    currentSnapshotId: string;
    draftId: string;
  },
): ProjectedTrailRevision {
  if (
    !Number.isInteger(previousSourceCount) ||
    previousSourceCount < 1 ||
    previousSourceCount >= sources.length
  ) {
    throw new Error(
      "A revision requires at least one prior and one new source.",
    );
  }

  const previousSnapshot = reconcileDeal(
    metadata,
    sources.slice(0, previousSourceCount),
    extractions.slice(0, previousSourceCount),
    { snapshotId: options.previousSnapshotId },
  );
  const current = projectTrail(metadata, sources, extractions, {
    snapshotId: options.currentSnapshotId,
    draftId: options.draftId,
  });

  return {
    ...current,
    previousSnapshot,
    revision: buildTrailRevision(previousSnapshot, current.snapshot),
  };
}
