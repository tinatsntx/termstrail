import { describe, expect, it } from "vitest";

import { selectVerifiedV3CorrectionCheck } from "./canonical-demo";

describe("recorded v3 correction disclosure", () => {
  it("projects only the exact passed one-fixture correction boundary", () => {
    expect(
      selectVerifiedV3CorrectionCheck({
        status: "passed",
        requestNumber: 4,
        fixtureId: "vague-payment-message",
        broaderLiveSuiteResumed: false,
        resultPath: "evals/live/v3-correction-result.json",
      }),
    ).toEqual({
      status: "passed",
      requestNumber: 4,
      fixtureId: "vague-payment-message",
      broaderLiveSuiteResumed: false,
      resultPath: "evals/live/v3-correction-result.json",
    });
  });

  it("does not present a failed, broadened, or missing correction as verified", () => {
    expect(selectVerifiedV3CorrectionCheck(undefined)).toBeUndefined();
    expect(
      selectVerifiedV3CorrectionCheck({
        status: "failed",
        requestNumber: 4,
        fixtureId: "vague-payment-message",
        broaderLiveSuiteResumed: false,
        resultPath: "evals/live/v3-correction-result.json",
      }),
    ).toBeUndefined();
    expect(
      selectVerifiedV3CorrectionCheck({
        status: "passed",
        requestNumber: 4,
        fixtureId: "vague-payment-message",
        broaderLiveSuiteResumed: true,
        resultPath: "evals/live/v3-correction-result.json",
      }),
    ).toBeUndefined();
  });
});
