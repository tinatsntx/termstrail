import { buildClarificationDraft } from "../domain/clarification";
import { reconcileDeal } from "../domain/reconcile";
import { buildTrailRevision } from "../domain/revision";
import committedEvaluationReport from "../../public/evaluation-results.json";
import type {
  ClarificationDraft,
  DealSnapshot,
  SourceDocument,
  SourceExtraction,
  TrailRevision,
} from "../domain/schema";
import type { ExtractionProvider } from "../providers/extraction-provider";
import type {
  EvaluationMetric,
  OfflineEvaluationReport,
} from "../evaluation/runner";
import { MockExtractionProvider } from "../providers/mock-provider";
import {
  canonicalDeal,
  canonicalExtractions,
  canonicalGroundTruth,
  canonicalSources,
} from "./canonical";
import {
  canonicalResponseExtraction,
  canonicalResponseSource,
  canonicalRevisedGroundTruth,
} from "./canonical-response";

export interface CanonicalResponseDemo {
  source: SourceDocument;
  sources: SourceDocument[];
  snapshot: DealSnapshot;
  clarificationDraft: ClarificationDraft;
  revision: TrailRevision;
  groundTruth: typeof canonicalRevisedGroundTruth;
}

export interface CanonicalDemo {
  sources: SourceDocument[];
  snapshot: DealSnapshot;
  clarificationDraft: ClarificationDraft;
  groundTruth: typeof canonicalGroundTruth;
  response: CanonicalResponseDemo;
  evaluation: {
    fixtureCount: number;
    measuredAt: string;
    metrics: EvaluationMetric[];
    knownFailures: string[];
    limitations: string[];
    liveEvaluation: OfflineEvaluationReport["liveEvaluation"];
  };
}

const evaluationReport =
  committedEvaluationReport as unknown as OfflineEvaluationReport;

export async function buildCanonicalResponseDemo(options: {
  previousSnapshot: DealSnapshot;
  previousSources: SourceDocument[];
  previousExtractions: SourceExtraction[];
  provider: ExtractionProvider;
}): Promise<CanonicalResponseDemo> {
  const responseExtraction = await options.provider.extract({
    source: canonicalResponseSource,
  });
  const sources = [...options.previousSources, canonicalResponseSource];
  const snapshot = reconcileDeal(
    canonicalDeal,
    sources,
    [...options.previousExtractions, responseExtraction],
    { snapshotId: "snapshot-revised-demo" },
  );

  return {
    source: canonicalResponseSource,
    sources,
    snapshot,
    clarificationDraft: buildClarificationDraft(snapshot, {
      id: "draft-response-demo",
    }),
    revision: buildTrailRevision(options.previousSnapshot, snapshot),
    groundTruth: canonicalRevisedGroundTruth,
  };
}

export async function buildCanonicalDemo(): Promise<CanonicalDemo> {
  const provider = new MockExtractionProvider([
    ...canonicalExtractions,
    canonicalResponseExtraction,
  ]);
  const extractions = await Promise.all(
    canonicalSources.map((source) => provider.extract({ source })),
  );
  const snapshot = reconcileDeal(canonicalDeal, canonicalSources, extractions);
  return {
    sources: canonicalSources,
    snapshot,
    clarificationDraft: buildClarificationDraft(snapshot),
    groundTruth: canonicalGroundTruth,
    response: await buildCanonicalResponseDemo({
      previousSnapshot: snapshot,
      previousSources: canonicalSources,
      previousExtractions: extractions,
      provider,
    }),
    evaluation: {
      fixtureCount: evaluationReport.fixtureCount,
      measuredAt: evaluationReport.measuredAt,
      metrics: Object.values(evaluationReport.metrics),
      knownFailures: evaluationReport.knownFailures,
      limitations: evaluationReport.limitations,
      liveEvaluation: evaluationReport.liveEvaluation,
    },
  };
}
