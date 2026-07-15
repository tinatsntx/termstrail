import { buildClarificationDraft } from "../domain/clarification";
import { validateSnapshotEvidence } from "../domain/evidence";
import { reconcileDeal } from "../domain/reconcile";
import {
  sourceDocumentSchema,
  sourceExtractionSchema,
  type EvidenceClaim,
  type Finding,
} from "../domain/schema";
import { MockExtractionProvider } from "../providers/mock-provider";
import {
  CRITICAL_EVALUATION_FIELDS,
  EVALUATION_VERSION,
  syntheticEvaluationFixtures,
} from "./fixtures";

export interface EvaluationMetric {
  label: string;
  target: string;
  numerator: number;
  denominator: number;
  percent: number;
  passed: boolean;
}

export interface FixtureEvaluationResult {
  id: string;
  title: string;
  structuredOutputValid: boolean;
  arithmeticCorrect: boolean;
  outcomeAgreement: boolean;
  sourceReferencesResolvable: boolean;
  clarificationQuestionsTied: boolean;
  expectedOutcome: {
    coverageScore: number;
    status: string;
    unresolvedConditionCount: number;
  };
  observedOutcome: {
    coverageScore: number;
    status: string;
    unresolvedConditionCount: number;
  };
  expectedRiskFindingPairs: string[];
  observedRiskFindingPairs: string[];
  knownFailure?: string;
}

export interface OfflineEvaluationReport {
  evaluationVersion: string;
  measuredAt: string;
  fixtureCount: number;
  providerMode: "mock";
  liveCalls: 0;
  metrics: {
    structuredOutputValidity: EvaluationMetric;
    deterministicArithmeticCorrectness: EvaluationMetric;
    criticalFieldExtractionAccuracy: EvaluationMetric;
    findingCategoryPrecision: EvaluationMetric;
    findingCategoryRecall: EvaluationMetric;
    sourceReferenceResolvability: EvaluationMetric;
    clarificationQuestionsTiedToFindings: EvaluationMetric;
    fixtureOutcomeAgreement: EvaluationMetric;
  };
  fixtureResults: FixtureEvaluationResult[];
  knownFailures: string[];
  limitations: string[];
  liveEvaluation: {
    status: "not_run_protected";
    reason: string;
  };
}

const MEASURED_AT = "2026-07-15T17:51:18.000Z";

function percent(numerator: number, denominator: number) {
  if (denominator === 0) return 100;
  return Math.round((numerator / denominator) * 10_000) / 100;
}

function exactMetric(
  label: string,
  numerator: number,
  denominator: number,
): EvaluationMetric {
  const measured = percent(numerator, denominator);
  return {
    label,
    target: "100%",
    numerator,
    denominator,
    percent: measured,
    passed: measured === 100,
  };
}

function thresholdMetric(
  label: string,
  numerator: number,
  denominator: number,
  threshold: number,
): EvaluationMetric {
  const measured = percent(numerator, denominator);
  return {
    label,
    target: `>=${threshold}%`,
    numerator,
    denominator,
    percent: measured,
    passed: measured >= threshold,
  };
}

function claimTruthKey(claim: EvidenceClaim) {
  const normalizedValue =
    claim.amountCents === undefined
      ? String(claim.value).trim().toLowerCase()
      : String(claim.amountCents);
  return `${claim.field}:${normalizedValue}`;
}

function criticalClaimKeys(claims: EvidenceClaim[]) {
  return new Set(
    claims
      .filter((claim) => CRITICAL_EVALUATION_FIELDS.has(claim.field))
      .map(claimTruthKey),
  );
}

function riskFindingPairs(findings: Finding[]) {
  return findings
    .filter((finding) => finding.category !== "documented")
    .map((finding) => `${finding.id}:${finding.category}`);
}

function setCounts(expected: Set<string>, observed: Set<string>) {
  let truePositive = 0;
  for (const item of observed) {
    if (expected.has(item)) truePositive += 1;
  }
  return {
    truePositive,
    falsePositive: [...observed].filter((item) => !expected.has(item)).length,
    falseNegative: [...expected].filter((item) => !observed.has(item)).length,
  };
}

export async function runOfflineEvaluation(): Promise<OfflineEvaluationReport> {
  const fixtureResults: FixtureEvaluationResult[] = [];
  let structuredValid = 0;
  let arithmeticCorrect = 0;
  let outcomeAgreement = 0;
  let resolvable = 0;
  let clarificationTied = 0;
  let criticalTruePositive = 0;
  let criticalFalsePositive = 0;
  let criticalFalseNegative = 0;
  let findingTruePositive = 0;
  let findingFalsePositive = 0;
  let findingFalseNegative = 0;

  for (const fixture of syntheticEvaluationFixtures) {
    const parsedSources = sourceDocumentSchema.array().parse(fixture.sources);
    const parsedExtractions = sourceExtractionSchema
      .array()
      .parse(fixture.extractions);
    structuredValid += 1;

    const provider = new MockExtractionProvider(parsedExtractions);
    const providerExtractions = await Promise.all(
      parsedSources.map((source) => provider.extract({ source })),
    );
    const snapshot = reconcileDeal(
      fixture.metadata,
      parsedSources,
      providerExtractions,
      { snapshotId: `snapshot-eval-${fixture.id}` },
    );
    const draft = buildClarificationDraft(snapshot, {
      id: `draft-eval-${fixture.id}`,
    });

    const arithmeticMatches =
      snapshot.calculation.calculatedTotalCents ===
        fixture.groundTruth.calculation.calculatedTotalCents &&
      snapshot.calculation.statedTotalCents ===
        fixture.groundTruth.calculation.statedTotalCents &&
      snapshot.calculation.unexplainedCents ===
        fixture.groundTruth.calculation.unexplainedCents;
    if (arithmeticMatches) arithmeticCorrect += 1;

    const expectedRisk = new Set(fixture.groundTruth.riskFindingPairs);
    const observedRiskPairs = riskFindingPairs(snapshot.findings);
    const observedRisk = new Set(observedRiskPairs);
    const findingCounts = setCounts(expectedRisk, observedRisk);
    findingTruePositive += findingCounts.truePositive;
    findingFalsePositive += findingCounts.falsePositive;
    findingFalseNegative += findingCounts.falseNegative;

    const expectedCritical = criticalClaimKeys(
      fixture.truthExtractions.flatMap((extraction) => extraction.claims),
    );
    const observedCritical = criticalClaimKeys(snapshot.evidenceClaims);
    const criticalCounts = setCounts(expectedCritical, observedCritical);
    criticalTruePositive += criticalCounts.truePositive;
    criticalFalsePositive += criticalCounts.falsePositive;
    criticalFalseNegative += criticalCounts.falseNegative;

    const sourceReferencesResolvable =
      validateSnapshotEvidence(snapshot).length === 0;
    if (sourceReferencesResolvable) resolvable += 1;

    const actionableFindingIds = snapshot.findings
      .filter(
        (finding) =>
          finding.category === "unexplained" || finding.unresolvedCondition,
      )
      .map((finding) => finding.id);
    const clarificationQuestionsTied =
      JSON.stringify(draft.relatedFindingIds) ===
      JSON.stringify(actionableFindingIds);
    if (clarificationQuestionsTied) clarificationTied += 1;

    const outcomeMatches =
      snapshot.coverage.score === fixture.groundTruth.coverageScore &&
      snapshot.status === fixture.groundTruth.status &&
      snapshot.unresolvedConditionCount ===
        fixture.groundTruth.unresolvedConditionCount &&
      JSON.stringify(observedRiskPairs) ===
        JSON.stringify(fixture.groundTruth.riskFindingPairs);
    if (outcomeMatches) outcomeAgreement += 1;

    fixtureResults.push({
      id: fixture.id,
      title: fixture.title,
      structuredOutputValid: true,
      arithmeticCorrect: arithmeticMatches,
      outcomeAgreement: outcomeMatches,
      sourceReferencesResolvable,
      clarificationQuestionsTied,
      expectedOutcome: {
        coverageScore: fixture.groundTruth.coverageScore,
        status: fixture.groundTruth.status,
        unresolvedConditionCount: fixture.groundTruth.unresolvedConditionCount,
      },
      observedOutcome: {
        coverageScore: snapshot.coverage.score,
        status: snapshot.status,
        unresolvedConditionCount: snapshot.unresolvedConditionCount,
      },
      expectedRiskFindingPairs: fixture.groundTruth.riskFindingPairs,
      observedRiskFindingPairs: observedRiskPairs,
      knownFailure: fixture.knownFailure,
    });
  }

  const criticalDenominator =
    criticalTruePositive + criticalFalsePositive + criticalFalseNegative;
  const findingPrecisionDenominator =
    findingTruePositive + findingFalsePositive;
  const findingRecallDenominator = findingTruePositive + findingFalseNegative;
  const fixtureCount = syntheticEvaluationFixtures.length;
  const knownFailures = fixtureResults
    .filter((result) => !result.outcomeAgreement)
    .map(
      (result) =>
        `${result.id}: ${result.knownFailure ?? "Observed outcome differs from committed ground truth."}`,
    );

  return {
    evaluationVersion: EVALUATION_VERSION,
    measuredAt: MEASURED_AT,
    fixtureCount,
    providerMode: "mock",
    liveCalls: 0,
    metrics: {
      structuredOutputValidity: exactMetric(
        "Structured-output validity",
        structuredValid,
        fixtureCount,
      ),
      deterministicArithmeticCorrectness: exactMetric(
        "Deterministic arithmetic correctness",
        arithmeticCorrect,
        fixtureCount,
      ),
      criticalFieldExtractionAccuracy: thresholdMetric(
        "Critical-field extraction accuracy",
        criticalTruePositive,
        criticalDenominator,
        90,
      ),
      findingCategoryPrecision: thresholdMetric(
        "Finding-category precision",
        findingTruePositive,
        findingPrecisionDenominator,
        90,
      ),
      findingCategoryRecall: thresholdMetric(
        "Finding-category recall",
        findingTruePositive,
        findingRecallDenominator,
        90,
      ),
      sourceReferenceResolvability: exactMetric(
        "Source-reference resolvability",
        resolvable,
        fixtureCount,
      ),
      clarificationQuestionsTiedToFindings: exactMetric(
        "Clarification questions tied to findings",
        clarificationTied,
        fixtureCount,
      ),
      fixtureOutcomeAgreement: thresholdMetric(
        "End-to-end fixture outcome agreement",
        outcomeAgreement,
        fixtureCount,
        90,
      ),
    },
    fixtureResults,
    knownFailures,
    limitations: [
      "The offline scores measure committed synthetic sources and mock outputs; they are not a claim about live-model or OCR accuracy.",
      "One fixture deliberately omits a source-stated APR from its mock extraction so metric failure propagation remains visible.",
      "PDF and image fixtures validate evidence contracts and deterministic behavior, not visual OCR quality.",
      "TermsTrail displays documented tax amounts but does not independently calculate tax rates or provide legal or financial advice.",
    ],
    liveEvaluation: {
      status: "not_run_protected",
      reason:
        "Paid live evaluation remains disabled until explicitly authorized with credentials and a call or spend cap.",
    },
  };
}
