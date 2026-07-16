import { buildClarificationDraft } from "../domain/clarification";
import { reconcileDeal } from "../domain/reconcile";
import { buildTrailRevision } from "../domain/revision";
import liveQualificationSummary from "../../evals/live/qualification-summary.json";
import recordedLiveHero from "../../evals/live/recorded-hero-result.json";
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

export interface RecordedV3CorrectionCheck {
  status: "passed";
  requestNumber: 4;
  fixtureId: "vague-payment-message";
  broaderLiveSuiteResumed: false;
  resultPath: "evals/live/v3-correction-result.json";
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
    recordedLiveQualification: {
      status: string;
      requestCount: number;
      cumulativeCostUsd: number;
      additionalFailure: string;
      v3CorrectionCheck?: RecordedV3CorrectionCheck;
      hero: {
        label: string;
        model: string;
        completedAtUtc: string;
        claimCount: number;
        gateCount: number;
        estimatedCostUsd: number;
        unexplainedCents: number;
      };
    };
  };
}

const evaluationReport =
  committedEvaluationReport as unknown as OfflineEvaluationReport;
const qualificationSummary = liveQualificationSummary as {
  status: string;
  missionBoundary: { actualApiRequests: number };
  estimatedCumulativeCostUsd: number;
  requests: Array<{ fixtureId: string; knownFailure?: string }>;
  v3CorrectionCheck?: {
    status: string;
    requestNumber: number;
    fixtureId: string;
    broaderLiveSuiteResumed: boolean;
    resultPath: string;
  };
};
const acceptedRecordedHero = recordedLiveHero as {
  label: string;
  run: {
    returnedModel: string;
    completedAtUtc: string;
    estimatedCostUsd: number;
  };
  gates: Array<{ passed: boolean }>;
  extraction: { claims: unknown[] };
  snapshot: { calculation: { unexplainedCents: number } };
};

export function selectVerifiedV3CorrectionCheck(
  input: typeof qualificationSummary.v3CorrectionCheck,
): RecordedV3CorrectionCheck | undefined {
  return input?.status === "passed" &&
    input.requestNumber === 4 &&
    input.fixtureId === "vague-payment-message" &&
    input.broaderLiveSuiteResumed === false &&
    input.resultPath === "evals/live/v3-correction-result.json"
    ? {
        status: "passed",
        requestNumber: 4,
        fixtureId: "vague-payment-message",
        broaderLiveSuiteResumed: false,
        resultPath: "evals/live/v3-correction-result.json",
      }
    : undefined;
}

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
      recordedLiveQualification: {
        status: qualificationSummary.status,
        requestCount: qualificationSummary.missionBoundary.actualApiRequests,
        cumulativeCostUsd: qualificationSummary.estimatedCumulativeCostUsd,
        additionalFailure:
          qualificationSummary.requests.find(
            (request) => request.fixtureId === "vague-payment-message",
          )?.knownFailure ?? "The representative suite stopped early.",
        v3CorrectionCheck: selectVerifiedV3CorrectionCheck(
          qualificationSummary.v3CorrectionCheck,
        ),
        hero: {
          label: acceptedRecordedHero.label,
          model: acceptedRecordedHero.run.returnedModel,
          completedAtUtc: acceptedRecordedHero.run.completedAtUtc,
          claimCount: acceptedRecordedHero.extraction.claims.length,
          gateCount: acceptedRecordedHero.gates.filter((gate) => gate.passed)
            .length,
          estimatedCostUsd: acceptedRecordedHero.run.estimatedCostUsd,
          unexplainedCents:
            acceptedRecordedHero.snapshot.calculation.unexplainedCents,
        },
      },
    },
  };
}
