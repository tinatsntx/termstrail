import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import fixtureDefinitions from "../evals/live/fixtures/qualification-fixtures.json";
import {
  LIVE_CORRECTION_ID,
  LIVE_CORRECTION_MAX_API_REQUESTS,
  LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
  LIVE_CORRECTION_MAX_USD,
  LIVE_CORRECTION_PURPOSE,
  allCorrectionGatesPassed,
  evaluateVaguePaymentCorrection,
  liveCorrectionResultSchema,
} from "../src/evaluation/live-correction";
import {
  LIVE_CORRECTION_CONTRACT_PATH,
  verifyLiveCorrectionRequestContract,
} from "../src/evaluation/live-correction-contract";
import {
  estimateQualificationCostUsd,
  parseLiveQualificationFixtures,
  sumLiveUsage,
} from "../src/evaluation/live-qualification";
import { prepareLiveSource } from "../src/live/source";
import type { LiveTokenUsage } from "../src/live/types";

const root = resolve(process.cwd());
const localResultPath = resolve(
  root,
  ".termstrail/live-v3-correction-result.json",
);
const summaryPath = resolve(root, "evals/live/qualification-summary.json");
const committedResultPath = resolve(
  root,
  "evals/live/v3-correction-result.json",
);
const lockPath = resolve(root, ".termstrail/live-v3-correction-attempt-1.lock");
const runLogPath = resolve(root, ".termstrail/live-runs.jsonl");

interface CorrectionLock {
  recordVersion: string;
  correctionId: string;
  baseSummarySha256: string;
  sourceSha256: string;
  requestContractSha256: string;
  approvedContractSha256: string;
  requestBuilderOrderSha256: string;
  requestCanonicalSha256: string;
  codeFingerprintSha256: string;
  maximumApiRequests: number;
  maximumUsd: number;
  maximumOutputTokens: number;
  requestUtf8Bytes: number;
  framingTokenBuffer: number;
  conservativeInputTokenUpperBound: number;
  conservativeReservationUsd: number;
  promptVersion: string;
  liveSchemaVersion: string;
}

interface CorrectionRunRecord {
  recordVersion: string;
  runId: string;
  timestamp: string;
  purpose: string;
  sourceHash: string;
  cacheKey: string;
  requestedModel: string;
  promptVersion: string;
  schemaVersion: string;
  event: "started" | "succeeded" | "failed";
  responseId?: string;
  returnedModel?: string;
  usage?: LiveTokenUsage;
  estimatedCostUsd?: number;
}

interface QualificationSummary {
  [key: string]: unknown;
  status: string;
  missionBoundary: {
    [key: string]: unknown;
    actualApiRequests: number;
    remainingUnspentApiRequests: number;
  };
  requests: Array<Record<string, unknown>>;
  totalUsage: LiveTokenUsage;
  estimatedCumulativeCostUsd: number;
  additionalFixtureResults: Array<{
    fixtureId: string;
    status: string;
  }>;
  localCorrectionAfterStop: {
    [key: string]: unknown;
    liveVerified: boolean;
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sha256(data: Uint8Array | string) {
  return createHash("sha256").update(data).digest("hex");
}

async function pathExists(path: string) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function correctionRunEvidence() {
  const selected = (await readFile(runLogPath, "utf8"))
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => ({
      line,
      record: JSON.parse(line) as CorrectionRunRecord,
    }))
    .filter(({ record }) => record.purpose === LIVE_CORRECTION_PURPOSE);
  return {
    records: selected.map(({ record }) => record),
    sha256: sha256(`${selected.map(({ line }) => line).join("\n")}\n`),
  };
}

async function main() {
  assert(
    !(await pathExists(committedResultPath)),
    "The committed v3 correction result already exists.",
  );
  const localResult = liveCorrectionResultSchema.parse(
    JSON.parse(await readFile(localResultPath, "utf8")),
  );
  const verifiedContract = await verifyLiveCorrectionRequestContract(root);
  assert(
    localResult.status === "passed" &&
      localResult.correctionId === LIVE_CORRECTION_ID &&
      localResult.usage &&
      localResult.extraction &&
      localResult.estimatedCostUsd !== undefined &&
      localResult.requestContractSha256 === verifiedContract.contractSha256 &&
      localResult.requestBuilderOrderSha256 ===
        verifiedContract.requestBuilderOrderSha256 &&
      localResult.requestCanonicalSha256 ===
        verifiedContract.requestCanonicalSha256 &&
      localResult.codeFingerprintSha256 ===
        verifiedContract.codeFingerprintSha256,
    "Only a complete passed correction result can be materialized.",
  );

  const lockBytes = await readFile(lockPath);
  const lock = JSON.parse(lockBytes.toString("utf8")) as CorrectionLock;
  assert(
    sha256(lockBytes) === localResult.lockSha256 &&
      lock.recordVersion === "1" &&
      lock.correctionId === LIVE_CORRECTION_ID &&
      lock.baseSummarySha256 === localResult.baseSummarySha256 &&
      lock.sourceSha256 === localResult.sourceSha256 &&
      lock.requestContractSha256 === localResult.requestContractSha256 &&
      lock.approvedContractSha256 === localResult.requestContractSha256 &&
      lock.requestBuilderOrderSha256 ===
        localResult.requestBuilderOrderSha256 &&
      lock.requestCanonicalSha256 === localResult.requestCanonicalSha256 &&
      lock.codeFingerprintSha256 === localResult.codeFingerprintSha256 &&
      lock.maximumApiRequests === LIVE_CORRECTION_MAX_API_REQUESTS &&
      lock.maximumUsd === LIVE_CORRECTION_MAX_USD &&
      lock.maximumOutputTokens === LIVE_CORRECTION_MAX_OUTPUT_TOKENS &&
      lock.requestUtf8Bytes === verifiedContract.reservation.requestUtf8Bytes &&
      lock.framingTokenBuffer ===
        verifiedContract.reservation.framingTokenBuffer &&
      lock.conservativeInputTokenUpperBound ===
        verifiedContract.reservation.conservativeInputTokenUpperBound &&
      lock.conservativeReservationUsd ===
        verifiedContract.reservation.maximumCostUsd &&
      lock.promptVersion === localResult.promptVersion &&
      lock.liveSchemaVersion === localResult.liveSchemaVersion,
    "The one-time correction lock does not match the passed result.",
  );

  const runEvidence = await correctionRunEvidence();
  const [started, succeeded] = runEvidence.records;
  assert(
    runEvidence.records.length === 2 &&
      started?.event === "started" &&
      succeeded?.event === "succeeded" &&
      started.runId === succeeded.runId &&
      started.cacheKey === succeeded.cacheKey &&
      started.sourceHash === localResult.sourceSha256 &&
      succeeded.sourceHash === localResult.sourceSha256 &&
      started.requestedModel === localResult.requestedModel &&
      succeeded.requestedModel === localResult.requestedModel &&
      started.promptVersion === localResult.promptVersion &&
      succeeded.promptVersion === localResult.promptVersion &&
      started.schemaVersion === localResult.liveSchemaVersion &&
      succeeded.schemaVersion === localResult.liveSchemaVersion &&
      succeeded.returnedModel === localResult.returnedModel &&
      typeof succeeded.responseId === "string" &&
      JSON.stringify(succeeded.usage) === JSON.stringify(localResult.usage) &&
      succeeded.estimatedCostUsd === localResult.estimatedCostUsd &&
      runEvidence.sha256 === localResult.runLogEvidenceSha256,
    "The provider run log does not prove one matching started/succeeded request.",
  );

  const summaryBytes = await readFile(summaryPath);
  assert(
    sha256(summaryBytes) === localResult.baseSummarySha256,
    "The qualification summary changed after the paid correction baseline.",
  );
  const summary = JSON.parse(
    summaryBytes.toString("utf8"),
  ) as QualificationSummary;
  assert(
    summary.status === "stopped_on_additional_fixture_failure" &&
      summary.missionBoundary?.actualApiRequests === 3 &&
      summary.missionBoundary?.remainingUnspentApiRequests === 2 &&
      Array.isArray(summary.requests) &&
      summary.requests.length === 3 &&
      summary.localCorrectionAfterStop?.liveVerified === false,
    "The qualification summary is not the expected three-request baseline.",
  );

  const fixture = parseLiveQualificationFixtures(fixtureDefinitions).find(
    (candidate) => candidate.id === "vague-payment-message",
  );
  assert(fixture, "The correction fixture is missing.");
  const prepared = await prepareLiveSource({
    source: fixture.source,
    trailSourceCount: 1,
    purpose: "live-v3-correction-vague-payment-message",
  });
  assert(
    prepared.sourceHash === localResult.sourceSha256,
    "The correction source no longer matches the paid request.",
  );
  const recomputedGates = evaluateVaguePaymentCorrection(
    fixture,
    localResult.extraction,
  );
  assert(
    allCorrectionGatesPassed(recomputedGates) &&
      JSON.stringify(recomputedGates) === JSON.stringify(localResult.gates),
    "The correction gates are stale or no longer pass.",
  );
  assert(
    estimateQualificationCostUsd(localResult.usage) ===
      localResult.estimatedCostUsd,
    "The correction cost does not match the recorded usage.",
  );

  const requests = [
    ...summary.requests,
    {
      requestNumber: 4,
      fixtureId: "vague-payment-message",
      providerOutcome: "succeeded",
      evaluationOutcome: "passed_v3_correction_check",
      completedAtUtc: succeeded.timestamp,
      requestedModel: localResult.requestedModel,
      returnedModel: localResult.returnedModel,
      promptVersion: localResult.promptVersion,
      liveSchemaVersion: localResult.liveSchemaVersion,
      usage: localResult.usage,
      estimatedCostUsd: localResult.estimatedCostUsd,
      gates: localResult.gates,
      unsupportedOrHallucinatedClaims: 0,
      acceptedForRecordedDemo: false,
      requestContractPath: LIVE_CORRECTION_CONTRACT_PATH,
      requestContractSha256: localResult.requestContractSha256,
      requestBuilderOrderSha256: localResult.requestBuilderOrderSha256,
      requestCanonicalSha256: localResult.requestCanonicalSha256,
      codeFingerprintSha256: localResult.codeFingerprintSha256,
      scope:
        "One-fixture correction verification only; the broader live suite was not resumed.",
    },
  ];
  const totalUsage = sumLiveUsage([summary.totalUsage, localResult.usage]);
  const estimatedCumulativeCostUsd = Number(
    (
      Number(summary.estimatedCumulativeCostUsd) + localResult.estimatedCostUsd
    ).toFixed(8),
  );
  const additionalFixtureResults = summary.additionalFixtureResults.map(
    (entry: { fixtureId: string; status: string }) =>
      entry.fixtureId === "vague-payment-message"
        ? { ...entry, status: "passed_v3_correction_check" }
        : entry,
  );
  const updatedSummary = {
    ...summary,
    completedAtUtc: localResult.completedAtUtc,
    missionBoundary: {
      ...summary.missionBoundary,
      actualApiRequests: 4,
      remainingUnspentApiRequests: 1,
    },
    requests,
    totalUsage,
    estimatedCumulativeCostUsd,
    projectedRemaining15FixtureCostUsd: Number(
      ((estimatedCumulativeCostUsd / requests.length) * 15).toFixed(8),
    ),
    projectionMethod:
      "Fifteen times the measured mean cost of the four paid project GPT requests; estimate, not invoice.",
    additionalFixtureResults,
    localCorrectionAfterStop: {
      ...summary.localCorrectionAfterStop,
      liveVerified: true,
      verifiedAtUtc: localResult.completedAtUtc,
      correctionResultPath: "evals/live/v3-correction-result.json",
    },
    v3CorrectionCheck: {
      correctionId: LIVE_CORRECTION_ID,
      status: "passed",
      requestNumber: 4,
      fixtureId: "vague-payment-message",
      broaderLiveSuiteResumed: false,
      resultPath: "evals/live/v3-correction-result.json",
      requestContractPath: LIVE_CORRECTION_CONTRACT_PATH,
      requestContractSha256: localResult.requestContractSha256,
      requestBuilderOrderSha256: localResult.requestBuilderOrderSha256,
      requestCanonicalSha256: localResult.requestCanonicalSha256,
      codeFingerprintSha256: localResult.codeFingerprintSha256,
    },
  };

  await writeFile(
    committedResultPath,
    `${JSON.stringify(localResult, null, 2)}\n`,
    { encoding: "utf8", flag: "wx" },
  );
  await writeFile(
    summaryPath,
    `${JSON.stringify(updatedSummary, null, 2)}\n`,
    "utf8",
  );
  console.log(
    `Materialized one passed v3 correction request; project GPT total is 4 requests with estimated cumulative cost $${estimatedCumulativeCostUsd.toFixed(8)}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Record failed.");
  process.exitCode = 1;
});
