import { describe, expect, it } from "vitest";

import qualificationSummary from "../../evals/live/qualification-summary.json";
import recordedHero from "../../evals/live/recorded-hero-result.json";
import {
  clarificationDraftSchema,
  dealSnapshotSchema,
  sourceExtractionSchema,
} from "../domain/schema";
import { validateSnapshotEvidence } from "../domain/evidence";

const qualificationRecord = qualificationSummary as {
  status: string;
  missionBoundary: {
    maximumApiRequests: number;
    actualApiRequests: number;
    remainingUnspentApiRequests: number;
  };
  requests: Array<{
    requestNumber: number;
    fixtureId: string;
    evaluationOutcome: string;
    recordedEstimateUsd?: number;
    recomputedEstimateUsd?: number;
  }>;
  totalUsage: {
    inputTokens: number;
    cachedInputTokens: number;
    cacheWriteTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  estimatedCumulativeCostUsd: number;
  heroPass: boolean;
  unsupportedOrHallucinatedClaims: number;
  cacheReplay: string;
  localCorrectionAfterStop: {
    promptVersion: string;
    liveSchemaVersion: string;
    liveVerified: boolean;
  };
  additionalFixtureResults: Array<{
    fixtureId: string;
    status: string;
  }>;
  v3CorrectionCheck?: {
    status: string;
    requestNumber: number;
    fixtureId: string;
    broaderLiveSuiteResumed: boolean;
    resultPath: string;
  };
};

describe("sanitized live qualification artifacts", () => {
  it("keeps the accepted synthetic hero schema- and evidence-valid", () => {
    const extraction = sourceExtractionSchema.parse(recordedHero.extraction);
    const snapshot = dealSnapshotSchema.parse(recordedHero.snapshot);
    const draft = clarificationDraftSchema.parse(
      recordedHero.clarificationDraft,
    );

    expect(recordedHero).toMatchObject({
      label: "Recorded GPT-5.6 result generated from synthetic data",
      acceptedForRecordedDemo: true,
      generatedFromNewLiveRequestOnPageLoad: false,
      source: { document: { synthetic: true } },
      run: {
        requestedModel: "gpt-5.6",
        returnedModel: "gpt-5.6-sol",
        promptVersion: "vehicle-quote-evidence-v2",
        liveSchemaVersion: "vehicle-quote-evidence-schema-v2",
      },
    });
    expect(recordedHero.gates.every((gate) => gate.passed)).toBe(true);
    expect(extraction.claims).toHaveLength(17);
    expect(validateSnapshotEvidence(snapshot)).toEqual([]);
    expect(snapshot.calculation.unexplainedCents).toBe(222_000);
    expect(draft.generatedBy).toBe("deterministic");
    expect(draft.deliveryState).toBe("not_sent");
  });

  it("records the historical stop and any narrow correction without overstating completion", () => {
    const correctionPassed =
      qualificationRecord.v3CorrectionCheck?.status === "passed";
    expect(qualificationRecord).toMatchObject({
      status: "stopped_on_additional_fixture_failure",
      missionBoundary: {
        maximumApiRequests: 5,
        actualApiRequests: correctionPassed ? 4 : 3,
        remainingUnspentApiRequests: correctionPassed ? 1 : 2,
      },
      heroPass: true,
      unsupportedOrHallucinatedClaims: 0,
      cacheReplay: "not_run_after_failure",
      localCorrectionAfterStop: {
        promptVersion: "vehicle-quote-evidence-v3",
        liveSchemaVersion: "vehicle-quote-evidence-schema-v3",
        liveVerified: correctionPassed,
      },
    });
    expect(qualificationRecord.requests).toHaveLength(correctionPassed ? 4 : 3);
    expect(qualificationRecord.requests[0]).toMatchObject({
      recordedEstimateUsd: 0.075525,
      recomputedEstimateUsd: 0.0802125,
    });
    expect(qualificationRecord.additionalFixtureResults).toEqual(
      expect.arrayContaining([
        {
          fixtureId: "conditional-incentive-image",
          status: "not_run_after_failure",
        },
        {
          fixtureId: "dealer-response-revision",
          status: "not_run_after_failure",
        },
      ]),
    );
    if (correctionPassed) {
      expect(qualificationRecord.v3CorrectionCheck).toMatchObject({
        status: "passed",
        requestNumber: 4,
        fixtureId: "vague-payment-message",
        broaderLiveSuiteResumed: false,
        resultPath: "evals/live/v3-correction-result.json",
      });
      expect(qualificationRecord.requests[3]).toMatchObject({
        requestNumber: 4,
        fixtureId: "vague-payment-message",
        evaluationOutcome: "passed_v3_correction_check",
      });
    } else {
      expect(qualificationRecord.totalUsage).toMatchObject({
        inputTokens: 10_915,
        cachedInputTokens: 0,
        cacheWriteTokens: 10_906,
        outputTokens: 3_808,
        totalTokens: 14_723,
      });
      expect(qualificationRecord.estimatedCumulativeCostUsd).toBe(0.1824475);
      expect(qualificationRecord.v3CorrectionCheck).toBeUndefined();
    }
  });

  it("contains no credential or provider-response identifier", () => {
    const serialized = JSON.stringify({ qualificationSummary, recordedHero });
    expect(serialized).not.toContain("OPENAI_API_KEY");
    expect(serialized).not.toMatch(/sk-[A-Za-z0-9_-]{16,}/);
    expect(serialized).not.toContain("responseId");
  });
});
