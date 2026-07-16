import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { z } from "zod";

import { POST } from "../src/app/api/live-extract/route";
import { sourceExtractionSchema } from "../src/domain/schema";
import {
  LIVE_CORRECTION_ID,
  LIVE_CORRECTION_MAX_API_REQUESTS,
  LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
  LIVE_CORRECTION_MAX_USD,
  LIVE_CORRECTION_PURPOSE,
  allCorrectionGatesPassed,
  evaluateVaguePaymentCorrection,
  liveCorrectionResultSchema,
  type LiveCorrectionResult,
} from "../src/evaluation/live-correction";
import {
  LIVE_CORRECTION_APPROVED_CONTRACT_SHA256_ENV,
  assertLiveCorrectionAuthorizationPin,
  verifyLiveCorrectionRequestContract,
} from "../src/evaluation/live-correction-contract";
import { estimateQualificationCostUsd } from "../src/evaluation/live-qualification";
import { loadLiveAiConfig } from "../src/live/config";
import {
  LIVE_PROMPT_VERSION,
  LIVE_SCHEMA_VERSION,
} from "../src/live/model-schema";

const root = resolve(process.cwd());
const summaryPath = resolve(root, "evals/live/qualification-summary.json");
const runLogPath = resolve(root, ".termstrail/live-runs.jsonl");
const lockPath = resolve(root, ".termstrail/live-v3-correction-attempt-1.lock");
const resultPath = resolve(root, ".termstrail/live-v3-correction-result.json");

const routeUsageSchema = z
  .object({
    inputTokens: z.number().int().nonnegative(),
    cachedInputTokens: z.number().int().nonnegative(),
    cacheWriteTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    reasoningTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
  })
  .strict();

const routeSuccessSchema = z
  .object({
    ok: z.literal(true),
    sourceHash: z.string(),
    cacheHit: z.boolean(),
    liveCallMade: z.boolean(),
    usage: routeUsageSchema,
    estimatedCostUsd: z.number().nonnegative(),
    extraction: sourceExtractionSchema,
    budget: z
      .object({
        callsMade: z.number().int(),
        maxCalls: z.number().int(),
        estimatedSpentUsd: z.number().nonnegative(),
        maxUsd: z.number().positive().optional(),
      })
      .strict(),
  })
  .passthrough();

const routeFailureSchema = z
  .object({
    ok: z.literal(false),
    error: z
      .object({
        code: z.string().min(1),
        message: z.string().min(1),
      })
      .strict(),
  })
  .strict();

interface Preflight {
  baseSummarySha256: string;
  sourceSha256: string;
  requestContractSha256: string;
  requestBuilderOrderSha256: string;
  requestCanonicalSha256: string;
  codeFingerprintSha256: string;
  conservativeReservationUsd: number;
  requestUtf8Bytes: number;
  framingTokenBuffer: number;
  conservativeInputTokenUpperBound: number;
  fixture: Awaited<
    ReturnType<typeof verifyLiveCorrectionRequestContract>
  >["fixture"];
}

interface ProviderRunRecord {
  runId?: string;
  timestamp?: string;
  purpose?: string;
  sourceHash?: string;
  cacheKey?: string;
  requestedModel?: string;
  promptVersion?: string;
  schemaVersion?: string;
  event?: string;
  returnedModel?: string;
  usage?: unknown;
  estimatedCostUsd?: number;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sha256(data: Uint8Array | string) {
  return createHash("sha256").update(data).digest("hex");
}

async function pathHasContent(path: string) {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
}

function safeFailure(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The correction check failed without a provider retry.";
}

async function providerRunEvidence() {
  if (!(await pathHasContent(runLogPath))) {
    return {
      records: [] as ProviderRunRecord[],
      requestCount: 0,
      sha256: undefined as string | undefined,
    };
  }
  const lines = (await readFile(runLogPath, "utf8"))
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  const selected = lines
    .map((line) => ({ line, record: JSON.parse(line) as ProviderRunRecord }))
    .filter(({ record }) => record.purpose === LIVE_CORRECTION_PURPOSE);
  return {
    records: selected.map(({ record }) => record),
    requestCount: selected.filter(({ record }) => record.event === "started")
      .length,
    sha256:
      selected.length > 0
        ? sha256(`${selected.map(({ line }) => line).join("\n")}\n`)
        : undefined,
  };
}

async function providerRequestCount() {
  return (await providerRunEvidence()).requestCount;
}

async function preflight(): Promise<Preflight> {
  assert(
    LIVE_PROMPT_VERSION === "vehicle-quote-evidence-v3" &&
      LIVE_SCHEMA_VERSION === "vehicle-quote-evidence-schema-v3",
    "The correction check requires the offline-proven v3 prompt and schema.",
  );

  const verifiedContract = await verifyLiveCorrectionRequestContract(root);
  const summaryBytes = await readFile(summaryPath);
  const summary = JSON.parse(summaryBytes.toString("utf8")) as {
    status?: string;
    missionBoundary?: {
      actualApiRequests?: number;
      remainingUnspentApiRequests?: number;
    };
    requests?: Array<{
      requestNumber?: number;
      fixtureId?: string;
      evaluationOutcome?: string;
    }>;
    localCorrectionAfterStop?: { liveVerified?: boolean };
  };
  const historicalFailure = summary.requests?.find(
    (request) => request.requestNumber === 3,
  );
  assert(
    summary.status === "stopped_on_additional_fixture_failure" &&
      summary.missionBoundary?.actualApiRequests === 3 &&
      summary.missionBoundary.remainingUnspentApiRequests === 2 &&
      historicalFailure?.fixtureId === "vague-payment-message" &&
      historicalFailure.evaluationOutcome === "failed" &&
      summary.localCorrectionAfterStop?.liveVerified === false,
    "The committed three-request stop record is not the expected correction baseline.",
  );

  const reservation = verifiedContract.reservation;
  assert(
    reservation.maximumCostUsd < LIVE_CORRECTION_MAX_USD,
    "The one-fixture request cannot fit beneath the $0.10 fresh-process cap.",
  );
  assert(
    (await providerRequestCount()) === 0,
    "A provider attempt already exists for this one-time correction purpose.",
  );

  return {
    baseSummarySha256: sha256(summaryBytes),
    sourceSha256: verifiedContract.prepared.sourceHash,
    requestContractSha256: verifiedContract.contractSha256,
    requestBuilderOrderSha256: verifiedContract.requestBuilderOrderSha256,
    requestCanonicalSha256: verifiedContract.requestCanonicalSha256,
    codeFingerprintSha256: verifiedContract.codeFingerprintSha256,
    conservativeReservationUsd: reservation.maximumCostUsd,
    requestUtf8Bytes: reservation.requestUtf8Bytes,
    framingTokenBuffer: reservation.framingTokenBuffer,
    conservativeInputTokenUpperBound:
      reservation.conservativeInputTokenUpperBound,
    fixture: verifiedContract.fixture,
  };
}

function baseResult(
  prepared: Preflight,
  startedAtUtc: string,
  completedAtUtc: string,
  evidence: {
    lockSha256?: string;
    runLogEvidenceSha256?: string;
  } = {},
) {
  return {
    recordVersion: "1" as const,
    correctionId: LIVE_CORRECTION_ID,
    startedAtUtc,
    completedAtUtc,
    baseSummarySha256: prepared.baseSummarySha256,
    sourceSha256: prepared.sourceSha256,
    requestContractSha256: prepared.requestContractSha256,
    requestBuilderOrderSha256: prepared.requestBuilderOrderSha256,
    requestCanonicalSha256: prepared.requestCanonicalSha256,
    codeFingerprintSha256: prepared.codeFingerprintSha256,
    ...evidence,
    requestedModel: "gpt-5.6" as const,
    promptVersion: "vehicle-quote-evidence-v3" as const,
    liveSchemaVersion: "vehicle-quote-evidence-schema-v3" as const,
    constraints: {
      maximumApiRequests: LIVE_CORRECTION_MAX_API_REQUESTS,
      maximumUsd: LIVE_CORRECTION_MAX_USD,
      maxOutputTokens: LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
      store: false as const,
      reasoningEffort: "low" as const,
      retries: 0 as const,
      tools: 0 as const,
      syntheticOnly: true as const,
      reviewedContractSha256Pinned: true as const,
    },
    routeInvocations: 1 as const,
  };
}

function createRouteRequest(prepared: Preflight) {
  const form = new FormData();
  form.set("synthetic", "true");
  form.set("id", prepared.fixture.source.id);
  form.set("kind", "text");
  form.set("name", prepared.fixture.source.name);
  form.set("locatorLabel", prepared.fixture.source.locatorLabel);
  form.set("trailSourceCount", "1");
  form.set("purpose", LIVE_CORRECTION_PURPOSE);
  form.set("content", prepared.fixture.source.content);
  return new Request("http://localhost/api/live-extract", {
    method: "POST",
    body: form,
  });
}

async function writeResult(result: LiveCorrectionResult) {
  await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });
}

async function runAuthorizedCheck(prepared: Preflight) {
  if (process.env.TERMS_TRAIL_CORRECTION_CHECK_AUTHORIZED !== "1") {
    throw new Error(
      "The one-call correction authorization guard is not enabled.",
    );
  }
  if ((await pathHasContent(lockPath)) || (await pathHasContent(resultPath))) {
    throw new Error("The one-time correction check was already attempted.");
  }
  assertLiveCorrectionAuthorizationPin(
    prepared.requestContractSha256,
    process.env[LIVE_CORRECTION_APPROVED_CONTRACT_SHA256_ENV],
  );

  const config = loadLiveAiConfig();
  assert(
    config.model === "gpt-5.6" &&
      config.maxCalls === LIVE_CORRECTION_MAX_API_REQUESTS &&
      config.maxUsd === LIVE_CORRECTION_MAX_USD &&
      config.maxOutputTokens === LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
    "The correction check requires exact gpt-5.6, one-call, and $0.10 caps.",
  );

  await mkdir(resolve(root, ".termstrail"), { recursive: true });
  const lockContents = `${JSON.stringify({
    recordVersion: "1",
    correctionId: LIVE_CORRECTION_ID,
    createdAtUtc: new Date().toISOString(),
    baseSummarySha256: prepared.baseSummarySha256,
    sourceSha256: prepared.sourceSha256,
    requestContractSha256: prepared.requestContractSha256,
    approvedContractSha256: prepared.requestContractSha256,
    requestBuilderOrderSha256: prepared.requestBuilderOrderSha256,
    requestCanonicalSha256: prepared.requestCanonicalSha256,
    codeFingerprintSha256: prepared.codeFingerprintSha256,
    maximumApiRequests: LIVE_CORRECTION_MAX_API_REQUESTS,
    maximumUsd: LIVE_CORRECTION_MAX_USD,
    maximumOutputTokens: LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
    requestUtf8Bytes: prepared.requestUtf8Bytes,
    framingTokenBuffer: prepared.framingTokenBuffer,
    conservativeInputTokenUpperBound: prepared.conservativeInputTokenUpperBound,
    conservativeReservationUsd: prepared.conservativeReservationUsd,
    promptVersion: LIVE_PROMPT_VERSION,
    liveSchemaVersion: LIVE_SCHEMA_VERSION,
  })}\n`;
  await writeFile(lockPath, lockContents, { encoding: "utf8", flag: "wx" });
  const lockSha256 = sha256(lockContents);

  const startedAtUtc = new Date().toISOString();
  let resultWritten = false;
  try {
    const response = await POST(createRouteRequest(prepared));
    const responseBody = (await response.json()) as unknown;
    const runEvidence = await providerRunEvidence();
    const apiRequests = runEvidence.requestCount;
    assert(
      apiRequests === 1,
      "The correction purpose did not make exactly one provider request.",
    );

    if (!response.ok) {
      const failure = routeFailureSchema.parse(responseBody).error;
      const result = liveCorrectionResultSchema.parse({
        ...baseResult(prepared, startedAtUtc, new Date().toISOString(), {
          lockSha256,
          runLogEvidenceSha256: runEvidence.sha256,
        }),
        status: "failed",
        apiRequests,
        liveCallMade: apiRequests === 1,
        cacheHit: false,
        gates: [],
        failure,
      });
      await writeResult(result);
      resultWritten = true;
      throw new Error(`${failure.code}: ${failure.message}`);
    }

    const outcome = routeSuccessSchema.parse(responseBody);
    assert(
      runEvidence.records.length === 2 &&
        runEvidence.records[0]?.event === "started" &&
        runEvidence.records[1]?.event === "succeeded" &&
        runEvidence.sha256 !== undefined &&
        outcome.sourceHash === prepared.sourceSha256 &&
        outcome.liveCallMade &&
        !outcome.cacheHit &&
        outcome.budget.callsMade === 1 &&
        outcome.budget.maxCalls === 1 &&
        outcome.budget.maxUsd === LIVE_CORRECTION_MAX_USD,
      "The correction response did not satisfy the one-call uncached boundary.",
    );
    const estimatedCostUsd = estimateQualificationCostUsd(outcome.usage);
    assert(
      estimatedCostUsd === outcome.estimatedCostUsd &&
        estimatedCostUsd <= LIVE_CORRECTION_MAX_USD,
      "The correction usage estimate is inconsistent with the $0.10 cap.",
    );
    const gates = evaluateVaguePaymentCorrection(
      prepared.fixture,
      outcome.extraction,
    );
    const passed = allCorrectionGatesPassed(gates);
    const result = liveCorrectionResultSchema.parse({
      ...baseResult(prepared, startedAtUtc, new Date().toISOString(), {
        lockSha256,
        runLogEvidenceSha256: runEvidence.sha256,
      }),
      status: passed ? "passed" : "failed",
      returnedModel: outcome.extraction.model,
      apiRequests,
      liveCallMade: outcome.liveCallMade,
      cacheHit: outcome.cacheHit,
      usage: outcome.usage,
      estimatedCostUsd,
      gates,
      extraction: outcome.extraction,
      failure: passed
        ? undefined
        : {
            code: "correction_gate_failed",
            message: gates
              .filter((gate) => !gate.passed)
              .map((gate) => `${gate.id}: ${gate.detail}`)
              .join(" "),
          },
    });
    await writeResult(result);
    resultWritten = true;
    if (!passed) {
      throw new Error(
        result.failure?.message ?? "The correction gates failed.",
      );
    }
    console.log(
      `The v3 correction check passed with exactly 1 API request and estimated cost $${estimatedCostUsd.toFixed(8)}.`,
    );
  } catch (error) {
    if (!resultWritten) {
      const runEvidence = await providerRunEvidence();
      const apiRequests = Math.min(1, runEvidence.requestCount);
      const result = liveCorrectionResultSchema.parse({
        ...baseResult(prepared, startedAtUtc, new Date().toISOString(), {
          lockSha256,
          runLogEvidenceSha256: runEvidence.sha256,
        }),
        status: "failed",
        apiRequests,
        liveCallMade: apiRequests === 1,
        cacheHit: false,
        gates: [],
        failure: {
          code: "correction_check_failed",
          message: safeFailure(error),
        },
      });
      await writeResult(result);
    }
    throw error;
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const confirmed = process.argv.includes("--confirm-authorized");
  if (Number(dryRun) + Number(confirmed) !== 1) {
    throw new Error(
      "Choose exactly one mode: --dry-run or --confirm-authorized.",
    );
  }

  const prepared = await preflight();
  if (dryRun) {
    console.log(
      JSON.stringify({
        status: "preflight_passed",
        correctionId: LIVE_CORRECTION_ID,
        fixtureId: prepared.fixture.id,
        sourceSha256: prepared.sourceSha256,
        requestContractSha256: prepared.requestContractSha256,
        requestBuilderOrderSha256: prepared.requestBuilderOrderSha256,
        requestCanonicalSha256: prepared.requestCanonicalSha256,
        codeFingerprintSha256: prepared.codeFingerprintSha256,
        promptVersion: LIVE_PROMPT_VERSION,
        liveSchemaVersion: LIVE_SCHEMA_VERSION,
        maximumApiRequests: LIVE_CORRECTION_MAX_API_REQUESTS,
        maximumUsd: LIVE_CORRECTION_MAX_USD,
        maximumOutputTokens: LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
        requestUtf8Bytes: prepared.requestUtf8Bytes,
        framingTokenBuffer: prepared.framingTokenBuffer,
        conservativeInputTokenUpperBound:
          prepared.conservativeInputTokenUpperBound,
        conservativeReservationUsd: prepared.conservativeReservationUsd,
        apiRequestsMadeByPreflight: 0,
        retries: 0,
        requiresFreshAuthorization: true,
        approvedContractSha256EnvironmentVariable:
          LIVE_CORRECTION_APPROVED_CONTRACT_SHA256_ENV,
      }),
    );
    return;
  }

  await runAuthorizedCheck(prepared);
}

main().catch((error: unknown) => {
  console.error(safeFailure(error));
  process.exitCode = 1;
});
