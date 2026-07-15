import { buildClarificationDraft } from "../domain/clarification";
import { reconcileDeal } from "../domain/reconcile";
import type {
  ClarificationDraft,
  DealSnapshot,
  SourceDocument,
} from "../domain/schema";
import { MockExtractionProvider } from "../providers/mock-provider";
import {
  canonicalDeal,
  canonicalExtractions,
  canonicalGroundTruth,
  canonicalSources,
} from "./canonical";

export interface CanonicalDemo {
  sources: SourceDocument[];
  snapshot: DealSnapshot;
  clarificationDraft: ClarificationDraft;
  groundTruth: typeof canonicalGroundTruth;
}

export async function buildCanonicalDemo(): Promise<CanonicalDemo> {
  const provider = new MockExtractionProvider(canonicalExtractions);
  const extractions = await Promise.all(
    canonicalSources.map((source) => provider.extract({ source })),
  );
  const snapshot = reconcileDeal(canonicalDeal, canonicalSources, extractions);
  return {
    sources: canonicalSources,
    snapshot,
    clarificationDraft: buildClarificationDraft(snapshot),
    groundTruth: canonicalGroundTruth,
  };
}
