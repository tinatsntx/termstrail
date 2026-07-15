import { describe, expect, it } from "vitest";

import { syntheticEvaluationFixtures } from "./fixtures";
import { runOfflineEvaluation } from "./runner";

describe("measured offline synthetic evaluation", () => {
  it("runs all twenty fixtures through the mock provider and deterministic engine", async () => {
    const report = await runOfflineEvaluation();

    expect(syntheticEvaluationFixtures).toHaveLength(20);
    expect(report.fixtureCount).toBe(20);
    expect(report.providerMode).toBe("mock");
    expect(report.liveCalls).toBe(0);
    expect(report.fixtureResults).toHaveLength(20);
    expect(
      report.fixtureResults.every((result) => result.structuredOutputValid),
    ).toBe(true);
    expect(
      report.fixtureResults.every((result) => result.arithmeticCorrect),
    ).toBe(true);
  });

  it("reports measured targets and the deliberate extraction failure honestly", async () => {
    const report = await runOfflineEvaluation();

    expect(
      report.fixtureResults
        .filter((result) => !result.outcomeAgreement)
        .map((result) => result.id),
    ).toEqual(["mock-misses-apr"]);
    expect(report.metrics.fixtureOutcomeAgreement).toMatchObject({
      numerator: 19,
      denominator: 20,
      percent: 95,
    });
    expect(
      Object.values(report.metrics)
        .filter((metric) => !metric.passed)
        .map((metric) => metric.label),
    ).toEqual([]);
    expect(report.metrics.structuredOutputValidity.percent).toBe(100);
    expect(report.metrics.deterministicArithmeticCorrectness.percent).toBe(100);
    expect(report.metrics.sourceReferenceResolvability.percent).toBe(100);
    expect(report.metrics.clarificationQuestionsTiedToFindings.percent).toBe(
      100,
    );
    expect(report.knownFailures).toHaveLength(1);
    expect(report.knownFailures[0]).toContain("mock-misses-apr");
    expect(report.liveEvaluation.status).toBe("not_run_protected");
  });

  it("keeps every ground-truth source fictional and every fixture identifier unique", () => {
    expect(
      syntheticEvaluationFixtures.every((fixture) =>
        fixture.sources.every((source) => source.synthetic),
      ),
    ).toBe(true);
    expect(
      new Set(syntheticEvaluationFixtures.map((fixture) => fixture.id)).size,
    ).toBe(20);
  });
});
