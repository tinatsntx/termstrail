import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";

import { z } from "zod";

import { POST } from "../src/app/api/live-extract/route";
import { buildClarificationDraft } from "../src/domain/clarification";
import { validateSnapshotEvidence } from "../src/domain/evidence";
import { reconcileDeal } from "../src/domain/reconcile";
import { buildTrailRevision } from "../src/domain/revision";
import {
  clarificationDraftSchema,
  dealSnapshotSchema,
  sourceExtractionSchema,
  trailRevisionSchema,
  type ClarificationDraft,
  type DealSnapshot,
  type SourceExtraction,
  type TrailRevision,
} from "../src/domain/schema";
import {
  allGatesPassed,
  estimateQualificationCostUsd,
  evaluateExpectedCalculation,
  evaluateFixtureExtraction,
  LIVE_QUALIFICATION_PRICING,
  parseLiveQualificationFixtures,
  sumLiveUsage,
  type LiveQualificationFixture,
  type QualificationGate,
} from "../src/evaluation/live-qualification";
import {
  LIVE_MAX_OUTPUT_TOKENS,
  loadLiveAiConfig,
  type LiveAiConfig,
} from "../src/live/config";
import { buildResponsesRequest } from "../src/live/openai-transport";
import {
  LIVE_PROMPT_VERSION,
  LIVE_SCHEMA_VERSION,
} from "../src/live/model-schema";
import { prepareLiveSource, type PreparedLiveSource } from "../src/live/source";
import type { LiveTokenUsage } from "../src/live/types";

const execFileAsync = promisify(execFile);
const root = resolve(process.cwd());
const fixtureDirectory = resolve(root, "evals/live/fixtures");
const fixtureDefinitionsPath = resolve(
  fixtureDirectory,
  "qualification-fixtures.json",
);
const localResultPath = resolve(
  root,
  ".termstrail/live-qualification-result.json",
);
const runLogPath = resolve(root, ".termstrail/live-runs.jsonl");
const priorResultArchivePath = resolve(
  root,
  ".termstrail/live-qualification-attempt-1.json",
);
const priorRunLogArchivePath = resolve(
  root,
  ".termstrail/live-runs-attempt-1.jsonl",
);
const rerunLockPath = resolve(
  root,
  ".termstrail/live-qualification-attempt-2.lock",
);
const committedSummaryPath = resolve(
  root,
  "evals/live/qualification-summary.json",
);

const MISSION_MAX_API_REQUESTS = 5;
const MISSION_MAX_USD = 2;
const AUTHORIZED_RERUN_MAX_NEW_REQUESTS = 4;
const AUTHORIZED_RERUN_MAX_NEW_USD = 0.5;
const PRIOR_RESULT_SHA256 =
  "dd461a3799b6cec5b28db352ff99f952537bb9255a7013ea2644cd1ce79135a2";
const PRIOR_RUN_LOG_SHA256 =
  "623e00e459d22905271298dbaae3c486361c5f64ad2b528904a21affd66ab752";

const REQUIRED_FIXTURE_ORDER = [
  "hero-composite",
  "vague-payment-message",
  "complete-worksheet",
  "conditional-incentive-image",
  "dealer-response-revision",
] as const;

const AUTHORIZED_RERUN_FIXTURE_ORDER = [
  "hero-composite",
  "vague-payment-message",
  "conditional-incentive-image",
  "dealer-response-revision",
] as const;

const HERO_DEAL = {
  dealer: "Ridgeway Motors",
  buyer: "Jordan Sample",
  vehicle: "2026 Meridian LX",
  reference: "LIVE-HERO-001",
} as const;

const COMPLETE_DEAL = {
  dealer: "Ridgeway Motors",
  buyer: "Jordan Sample",
  vehicle: "2026 Meridian LX",
  reference: "LIVE-COMPLETE-003",
} as const;

const usageSchema = z
  .object({
    inputTokens: z.number().int().nonnegative(),
    cachedInputTokens: z.number().int().nonnegative(),
    cacheWriteTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    reasoningTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
  })
  .strict();

const priorRunRecordSchema = z
  .object({
    recordVersion: z.literal("1"),
    runId: z.string().min(1),
    timestamp: z.string().datetime(),
    purpose: z.string().min(1),
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    cacheKey: z.string().regex(/^[a-f0-9]{64}$/),
    requestedModel: z.string().min(1),
    promptVersion: z.string().min(1),
    schemaVersion: z.string().min(1),
    event: z.enum(["started", "succeeded", "failed"]),
    responseId: z.string().min(1).optional(),
    returnedModel: z.string().min(1).optional(),
    usage: usageSchema.optional(),
    estimatedCostUsd: z.number().nonnegative().optional(),
    errorCode: z.string().min(1).optional(),
  })
  .passthrough();

const priorQualificationResultSchema = z
  .object({
    recordVersion: z.literal("1"),
    qualificationId: z.string().min(1),
    status: z.literal("failed"),
    apiRequestCount: z.literal(1),
    routeRequestCount: z.literal(1),
    heroPass: z.literal(false),
    knownFailures: z.array(z.string().min(1)).min(1),
  })
  .passthrough();

const successResponseSchema = z
  .object({
    ok: z.literal(true),
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    cacheKey: z.string().regex(/^[a-f0-9]{64}$/),
    cacheHit: z.boolean(),
    liveCallMade: z.boolean(),
    responseId: z.string().min(1),
    usage: usageSchema.optional(),
    estimatedCostUsd: z.number().nonnegative().optional(),
    extraction: sourceExtractionSchema,
    budget: z
      .object({
        callsMade: z.number().int().nonnegative(),
        maxCalls: z.number().int().positive(),
        estimatedSpentUsd: z.number().nonnegative(),
        maxUsd: z.number().positive().optional(),
      })
      .strict(),
  })
  .strict();

const failureResponseSchema = z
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

interface PreparedFixture {
  fixture: LiveQualificationFixture;
  bytes?: Uint8Array;
  sourceHash: string;
  estimatedInputTokens: number;
  preparedSource: PreparedLiveSource;
}

interface FixtureRunResult {
  id: string;
  category: string;
  source: {
    id: string;
    name: string;
    kind: string;
    sha256: string;
    pageCount?: number;
    synthetic: true;
  };
  returnedModel: string;
  usage: LiveTokenUsage;
  estimatedCostUsd: number;
  gates: QualificationGate[];
  passed: boolean;
  extraction: SourceExtraction;
  snapshot?: DealSnapshot;
  clarificationDraft?: ClarificationDraft;
  revision?: TrailRevision;
}

interface QualificationRunRecord {
  recordVersion: "1";
  qualificationId: string;
  status: "running" | "passed" | "failed";
  gitCommit: string;
  qualificationCodeFingerprint: string;
  startedAtUtc: string;
  completedAtUtc?: string;
  requestedModel: "gpt-5.6";
  promptVersion: string;
  liveSchemaVersion: string;
  maxOutputTokens: number;
  pricing: typeof LIVE_QUALIFICATION_PRICING;
  constraints: {
    maximumApiRequests: number;
    maximumUsd: number;
    maximumNewApiRequests: number;
    maximumNewUsd: number;
    store: false;
    reasoningEffort: "low";
    retries: 0;
    tools: 0;
    syntheticOnly: true;
  };
  apiRequestCount: number;
  newApiRequestCount: number;
  routeRequestCount: number;
  attemptedFixtureIds: string[];
  fixtureIds: string[];
  skippedFixtureIds: string[];
  skippedFixtureReason?: string;
  exactModelsReturned: string[];
  fixtures: FixtureRunResult[];
  heroPass: boolean;
  cacheProof?: {
    passed: boolean;
    cacheHit: boolean;
    liveCallMade: boolean;
    providerCallsAfterReplay: number;
    identicalExtraction: boolean;
  };
  totalUsage?: LiveTokenUsage;
  estimatedCumulativeCostUsd: number;
  projectedRemaining15FixtureCostUsd?: number;
  projectionMethod?: string;
  knownFailures: string[];
  priorAttempt?: PriorAttemptEvidence;
  recordedHero?: {
    label: "Recorded GPT-5.6 result generated from synthetic data";
    acceptedForRecordedDemo: true;
    source: LiveQualificationFixture["source"] & { sha256: string };
    extraction: SourceExtraction;
    snapshot: DealSnapshot;
    clarificationDraft: ClarificationDraft;
    model: string;
    usage: LiveTokenUsage;
    estimatedCostUsd: number;
  };
}

interface PriorAttemptEvidence {
  attemptId: "attempt-1";
  qualificationId: string;
  status: "failed";
  fixtureId: "hero-composite";
  requestedModel: "gpt-5.6";
  returnedModel: string;
  usage: LiveTokenUsage;
  recordedEstimateUsd: number;
  recomputedEstimateUsd: number;
  errorCode: "invalid_evidence_references";
  resultSha256: string;
  runLogSha256: string;
  archivedResultPath: ".termstrail/live-qualification-attempt-1.json";
  archivedRunLogPath: ".termstrail/live-runs-attempt-1.jsonl";
}

function hasFlag(flag: string) {
  return process.argv.slice(2).includes(flag);
}

async function pathHasContent(path: string) {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
}

async function pathExists(path: string) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function sha256File(path: string) {
  return sha256(await readFile(path));
}

async function loadPriorAttemptEvidence(
  hero: PreparedFixture,
): Promise<PriorAttemptEvidence> {
  if (!(await pathHasContent(localResultPath))) {
    throw new Error("The failed attempt result is missing.");
  }
  if (!(await pathHasContent(runLogPath))) {
    throw new Error("The failed attempt run log is missing.");
  }
  if (
    (await pathExists(priorResultArchivePath)) ||
    (await pathExists(priorRunLogArchivePath))
  ) {
    throw new Error(
      "Attempt-1 archive destinations already exist; no paid call may start.",
    );
  }

  const resultBytes = await readFile(localResultPath);
  const runLogBytes = await readFile(runLogPath);
  const resultSha256 = sha256(resultBytes);
  const runLogSha256 = sha256(runLogBytes);
  if (
    resultSha256 !== PRIOR_RESULT_SHA256 ||
    runLogSha256 !== PRIOR_RUN_LOG_SHA256
  ) {
    throw new Error(
      "Attempt 1 evidence hashes do not match the preserved failed run.",
    );
  }

  const result = priorQualificationResultSchema.parse(
    JSON.parse(resultBytes.toString("utf8")) as unknown,
  );
  const records = runLogBytes
    .toString("utf8")
    .trim()
    .split(/\r?\n/)
    .map((line) => priorRunRecordSchema.parse(JSON.parse(line) as unknown));

  if (records.length !== 2) {
    throw new Error("Attempt 1 must contain exactly one started/failed pair.");
  }
  const [started, failed] = records;
  if (
    !started ||
    !failed ||
    started.event !== "started" ||
    failed.event !== "failed" ||
    started.runId !== failed.runId ||
    started.purpose !== "live-qualification-hero-composite" ||
    failed.purpose !== started.purpose ||
    started.sourceHash !== hero.sourceHash ||
    failed.sourceHash !== hero.sourceHash ||
    started.requestedModel !== "gpt-5.6" ||
    failed.requestedModel !== "gpt-5.6" ||
    failed.errorCode !== "invalid_evidence_references" ||
    !failed.responseId ||
    !failed.returnedModel ||
    !/^gpt-5\.6(?:$|-)/.test(failed.returnedModel) ||
    !failed.usage ||
    failed.estimatedCostUsd === undefined ||
    !result.knownFailures.some((failure) =>
      failure.includes("invalid_evidence_references"),
    )
  ) {
    throw new Error(
      "Attempt 1 does not match the single known hero schema-validation failure.",
    );
  }

  const recomputedEstimateUsd = estimateQualificationCostUsd(failed.usage);
  if (
    Math.abs(failed.estimatedCostUsd - 0.075525) > 1e-9 ||
    Math.abs(recomputedEstimateUsd - 0.0802125) > 1e-9
  ) {
    throw new Error(
      "Attempt 1 usage does not reproduce its dated cost record.",
    );
  }

  return {
    attemptId: "attempt-1",
    qualificationId: result.qualificationId,
    status: "failed",
    fixtureId: "hero-composite",
    requestedModel: "gpt-5.6",
    returnedModel: failed.returnedModel,
    usage: failed.usage,
    recordedEstimateUsd: failed.estimatedCostUsd,
    recomputedEstimateUsd,
    errorCode: "invalid_evidence_references",
    resultSha256,
    runLogSha256,
    archivedResultPath: ".termstrail/live-qualification-attempt-1.json",
    archivedRunLogPath: ".termstrail/live-runs-attempt-1.jsonl",
  };
}

async function acquireRerunLock() {
  await mkdir(resolve(root, ".termstrail"), { recursive: true });
  await writeFile(
    rerunLockPath,
    `${JSON.stringify({
      recordVersion: "1",
      purpose: "termstrail-live-qualification-attempt-2",
      createdAtUtc: new Date().toISOString(),
      maximumNewApiRequests: AUTHORIZED_RERUN_MAX_NEW_REQUESTS,
      maximumNewUsd: AUTHORIZED_RERUN_MAX_NEW_USD,
    })}\n`,
    { encoding: "utf8", flag: "wx" },
  );
}

async function archivePriorAttempt(priorAttempt: PriorAttemptEvidence) {
  await rename(localResultPath, priorResultArchivePath);
  try {
    await rename(runLogPath, priorRunLogArchivePath);
  } catch (error) {
    await rename(priorResultArchivePath, localResultPath).catch(
      () => undefined,
    );
    throw error;
  }
  const [resultSha256, runLogSha256] = await Promise.all([
    sha256File(priorResultArchivePath),
    sha256File(priorRunLogArchivePath),
  ]);
  if (
    resultSha256 !== priorAttempt.resultSha256 ||
    runLogSha256 !== priorAttempt.runLogSha256
  ) {
    throw new Error("Attempt 1 archive verification failed.");
  }
}

async function loadFixtures() {
  const parsed = JSON.parse(
    await readFile(fixtureDefinitionsPath, { encoding: "utf8" }),
  ) as unknown;
  const fixtures = parseLiveQualificationFixtures(parsed);
  if (
    fixtures.map((fixture) => fixture.id).join(",") !==
    REQUIRED_FIXTURE_ORDER.join(",")
  ) {
    throw new Error("Qualification fixtures are not in the authorized order.");
  }
  return fixtures;
}

async function prepareFixture(
  fixture: LiveQualificationFixture,
): Promise<PreparedFixture> {
  const bytes = fixture.assetFile
    ? Uint8Array.from(
        await readFile(resolve(fixtureDirectory, fixture.assetFile)),
      )
    : undefined;
  const preparedSource = await prepareLiveSource({
    source: fixture.source,
    bytes,
    trailSourceCount: fixture.id === "dealer-response-revision" ? 2 : 1,
    purpose: `live-qualification-${fixture.id}`,
  });
  if (
    preparedSource.payload.kind === "pdf" &&
    preparedSource.payload.pageCount !== fixture.pageCount
  ) {
    throw new Error(
      `Fixture ${fixture.id} has ${preparedSource.payload.pageCount} pages; expected ${fixture.pageCount}.`,
    );
  }
  return {
    fixture,
    bytes,
    sourceHash: preparedSource.sourceHash,
    estimatedInputTokens: preparedSource.estimatedInputTokens,
    preparedSource,
  };
}

function assertRequestBoundary(
  preparedFixtures: PreparedFixture[],
  config: LiveAiConfig,
) {
  if (config.model !== "gpt-5.6") {
    throw new Error("The qualification requires the exact gpt-5.6 alias.");
  }
  if (config.maxOutputTokens > 2_500) {
    throw new Error("The qualification output limit exceeds 2,500 tokens.");
  }

  for (const prepared of preparedFixtures) {
    const request = buildResponsesRequest(prepared.preparedSource, config);
    if (
      request.model !== "gpt-5.6" ||
      request.store !== false ||
      request.stream !== false ||
      request.reasoning?.effort !== "low" ||
      request.max_output_tokens !== LIVE_MAX_OUTPUT_TOKENS ||
      request.truncation !== "disabled" ||
      request.tools !== undefined ||
      request.text?.format?.type !== "json_schema" ||
      request.text.format.strict !== true
    ) {
      throw new Error(
        `Fixture ${prepared.fixture.id} does not satisfy the request boundary.`,
      );
    }
  }

  const conservativeReservationUsd = preparedFixtures.reduce(
    (total, fixture) =>
      total +
      (fixture.estimatedInputTokens * 6.25 + LIVE_MAX_OUTPUT_TOKENS * 30) /
        1_000_000,
    0,
  );
  if (
    config.maxUsd === undefined ||
    conservativeReservationUsd >= config.maxUsd
  ) {
    throw new Error(
      "The bounded fixture plan cannot fit beneath its fresh-process spend cap.",
    );
  }
  return Number(conservativeReservationUsd.toFixed(8));
}

async function gitCommit() {
  const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  });
  return stdout.trim();
}

async function qualificationCodeFingerprint() {
  const paths = [
    "package.json",
    "package-lock.json",
    "src/domain/clarification.ts",
    "src/domain/currency.ts",
    "src/domain/evidence.ts",
    "src/domain/reconcile.ts",
    "src/domain/revision.ts",
    "src/domain/schema.ts",
    "src/live/cache.ts",
    "src/live/config.ts",
    "src/live/errors.ts",
    "src/live/evidence.ts",
    "src/live/prompt.ts",
    "src/live/model-schema.ts",
    "src/live/openai-transport.ts",
    "src/live/run-log.ts",
    "src/live/source.ts",
    "src/live/types.ts",
    "src/providers/openai-provider.ts",
    "src/app/api/live-extract/route.ts",
    "src/evaluation/live-qualification.ts",
    "scripts/live-qualification.ts",
    "evals/live/fixtures/qualification-fixtures.json",
    "evals/live/fixtures/termstrail-live-hero.pdf",
    "evals/live/fixtures/synthetic-complete-worksheet.pdf",
    "evals/live/fixtures/synthetic-conditional-incentive.jpg",
  ];
  const digest = createHash("sha256");
  for (const path of paths.sort()) {
    digest.update(path);
    digest.update("\0");
    digest.update(await readFile(resolve(root, path)));
    digest.update("\0");
  }
  return digest.digest("hex");
}

function createRouteRequest(prepared: PreparedFixture) {
  const form = new FormData();
  const { fixture, bytes } = prepared;
  form.set("synthetic", "true");
  form.set("id", fixture.source.id);
  form.set("kind", fixture.source.kind);
  form.set("name", fixture.source.name);
  form.set("locatorLabel", fixture.source.locatorLabel);
  form.set(
    "trailSourceCount",
    fixture.id === "dealer-response-revision" ? "2" : "1",
  );
  form.set("purpose", `live-qualification-${fixture.id}`);

  if (fixture.source.kind === "text" || fixture.source.kind === "response") {
    form.set("content", fixture.source.content);
  } else {
    if (!bytes) throw new Error(`Fixture ${fixture.id} is missing bytes.`);
    const arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    form.set(
      "file",
      new File([arrayBuffer], fixture.source.name, {
        type: fixture.source.mimeType,
      }),
    );
  }

  return new Request("http://localhost/api/live-extract", {
    method: "POST",
    body: form,
  });
}

async function callRoute(prepared: PreparedFixture) {
  const response = await POST(createRouteRequest(prepared));
  const body = (await response.json()) as unknown;
  const success = successResponseSchema.safeParse(body);
  if (success.success) {
    if (!response.ok) {
      throw new Error(
        "The live route returned a success body with an error status.",
      );
    }
    return success.data;
  }
  const failure = failureResponseSchema.safeParse(body);
  if (failure.success) {
    throw new Error(
      `Live route failed closed (${failure.data.error.code}): ${failure.data.error.message}`,
    );
  }
  throw new Error("The live route returned an invalid response envelope.");
}

async function readCurrentRunEvidence() {
  if (!(await pathHasContent(runLogPath))) {
    return {
      apiRequestCount: 0,
      terminalUsages: [] as LiveTokenUsage[],
      returnedModels: [] as string[],
      recomputedCostUsd: 0,
      unsettledRunCount: 0,
    };
  }
  const records = (await readFile(runLogPath, { encoding: "utf8" }))
    .trim()
    .split(/\r?\n/)
    .map((line) => priorRunRecordSchema.parse(JSON.parse(line) as unknown));
  const started = records.filter((record) => record.event === "started");
  const terminals = records.filter(
    (record) => record.event === "succeeded" || record.event === "failed",
  );
  const startedRunIds = new Set(started.map((record) => record.runId));
  if (
    startedRunIds.size !== started.length ||
    terminals.some((record) => !startedRunIds.has(record.runId))
  ) {
    throw new Error("The current live run log has inconsistent run ids.");
  }
  const terminalUsages = terminals.flatMap((record) =>
    record.usage ? [record.usage] : [],
  );
  return {
    apiRequestCount: started.length,
    terminalUsages,
    returnedModels: terminals.flatMap((record) =>
      record.returnedModel ? [record.returnedModel] : [],
    ),
    recomputedCostUsd: Number(
      terminalUsages
        .reduce(
          (total, usage) => total + estimateQualificationCostUsd(usage),
          0,
        )
        .toFixed(8),
    ),
    unsettledRunCount: started.filter(
      (record) =>
        !terminals.some((terminal) => terminal.runId === record.runId),
    ).length,
  };
}

function requireUsage(usage: LiveTokenUsage | undefined, fixtureId: string) {
  if (!usage) {
    throw new Error(`Fixture ${fixtureId} returned no usage metadata.`);
  }
  return usage;
}

function fixtureSourceRecord(prepared: PreparedFixture) {
  return {
    id: prepared.fixture.source.id,
    name: prepared.fixture.source.name,
    kind: prepared.fixture.source.kind,
    sha256: prepared.sourceHash,
    pageCount: prepared.fixture.pageCount,
    synthetic: true as const,
  };
}

function heroSpecificGates(
  snapshot: DealSnapshot,
  clarificationDraft: ClarificationDraft,
) {
  const expectedFindingIds = [
    "finding-unexplained-total",
    "finding-missing-apr",
    "finding-missing-term",
    "finding-missing-protection-optionality",
  ];
  const findingIds = new Set(snapshot.findings.map((finding) => finding.id));
  const draftFindingIds = new Set(clarificationDraft.relatedFindingIds);
  const evidenceIssues = validateSnapshotEvidence(snapshot);
  return [
    {
      id: "material-finding-evidence",
      passed: evidenceIssues.length === 0,
      detail:
        evidenceIssues.length === 0
          ? "Every material finding has valid evidence or searched-source linkage."
          : evidenceIssues.join(" "),
    },
    {
      id: "expected-discrepancy",
      passed: snapshot.calculation.unexplainedCents === 222_000,
      detail:
        snapshot.calculation.unexplainedCents === 222_000
          ? "Deterministic reconciliation detected the expected $2,220 discrepancy."
          : `The discrepancy was ${snapshot.calculation.unexplainedCents} cents.`,
    },
    {
      id: "clarification-traceability",
      passed:
        clarificationDraft.generatedBy === "deterministic" &&
        clarificationDraft.deliveryState === "not_sent" &&
        expectedFindingIds.every(
          (id) => findingIds.has(id) && draftFindingIds.has(id),
        ) &&
        clarificationDraft.relatedFindingIds.every((id) => findingIds.has(id)),
      detail:
        "The deterministic, unsent clarification draft is linked to the unresolved findings.",
    },
  ] satisfies QualificationGate[];
}

function responseRevisionGates(
  previousSnapshot: DealSnapshot,
  revisedSnapshot: DealSnapshot,
  revision: TrailRevision,
) {
  return [
    {
      id: "revision-reconciliation",
      passed:
        revisedSnapshot.calculation.calculatedTotalCents === 3_471_000 &&
        revisedSnapshot.calculation.statedTotalCents === 3_471_000 &&
        revisedSnapshot.calculation.unexplainedCents === 0,
      detail:
        "The dealer response itemizes $2,220 and deterministic reconciliation closes the gap.",
    },
    {
      id: "revision-diff",
      passed:
        previousSnapshot.calculation.unexplainedCents === 222_000 &&
        revisedSnapshot.calculation.unexplainedCents === 0 &&
        revision.resolvedFindingIds.includes("finding-unexplained-total"),
      detail:
        "The revision preserves the prior trail and marks the unexplained-total finding resolved.",
    },
  ] satisfies QualificationGate[];
}

function safeFailure(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Unknown qualification failure.";
}

async function writeLocalResult(record: QualificationRunRecord) {
  await mkdir(resolve(root, ".termstrail"), { recursive: true });
  await writeFile(localResultPath, `${JSON.stringify(record, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });
}

async function main() {
  const modes = [
    "--dry-run",
    "--dry-run-authorized-rerun",
    "--confirm-authorized",
    "--confirm-authorized-rerun",
  ].filter(hasFlag);
  if (modes.length !== 1) {
    throw new Error(
      "Choose exactly one qualification mode: initial or authorized-rerun, dry or confirmed.",
    );
  }
  const mode = modes[0];
  const dryRun = mode === "--dry-run" || mode === "--dry-run-authorized-rerun";
  const rerunMode =
    mode === "--dry-run-authorized-rerun" ||
    mode === "--confirm-authorized-rerun";

  const fixtures = await loadFixtures();
  const preparedFixtures = await Promise.all(fixtures.map(prepareFixture));
  const preparedById = new Map(
    preparedFixtures.map((prepared) => [prepared.fixture.id, prepared]),
  );
  const selectedIds = rerunMode
    ? AUTHORIZED_RERUN_FIXTURE_ORDER
    : REQUIRED_FIXTURE_ORDER;
  const selectedIdSet = new Set<string>(selectedIds);
  const selectedPreparedFixtures = selectedIds.map((fixtureId) => {
    const prepared = preparedById.get(fixtureId);
    if (!prepared) {
      throw new Error(`The selected fixture ${fixtureId} is missing.`);
    }
    return prepared;
  });
  const heroPrepared = preparedById.get("hero-composite");
  if (!heroPrepared) {
    throw new Error("The hero fixture is missing.");
  }

  const priorAttempt = rerunMode
    ? await loadPriorAttemptEvidence(heroPrepared)
    : undefined;
  const maximumNewApiRequests = rerunMode
    ? AUTHORIZED_RERUN_MAX_NEW_REQUESTS
    : MISSION_MAX_API_REQUESTS;
  const maximumNewUsd = rerunMode
    ? AUTHORIZED_RERUN_MAX_NEW_USD
    : MISSION_MAX_USD;
  const dryRunConfig: LiveAiConfig = {
    apiKey: "dry-run-placeholder",
    model: "gpt-5.6",
    maxCalls: maximumNewApiRequests,
    maxUsd: maximumNewUsd,
    maxOutputTokens: LIVE_MAX_OUTPUT_TOKENS,
    runLogPath: ".termstrail/live-runs.jsonl",
  };
  const conservativeReservationUsd = assertRequestBoundary(
    selectedPreparedFixtures,
    dryRunConfig,
  );
  const conservativeMissionTotalUsd = Number(
    (
      (priorAttempt?.recomputedEstimateUsd ?? 0) + conservativeReservationUsd
    ).toFixed(8),
  );
  if (conservativeMissionTotalUsd >= MISSION_MAX_USD) {
    throw new Error(
      "The selected rerun plan cannot fit beneath the cumulative $2 mission cap.",
    );
  }

  if (dryRun) {
    console.log(
      JSON.stringify({
        status: "preflight_passed",
        mode: rerunMode ? "authorized-rerun" : "initial",
        apiRequestsMadeByPreflight: 0,
        priorApiRequests: priorAttempt ? 1 : 0,
        maximumNewApiRequests,
        maximumMissionApiRequests: MISSION_MAX_API_REQUESTS,
        fixtureIds: selectedPreparedFixtures.map(
          (prepared) => prepared.fixture.id,
        ),
        skippedFixtureIds: fixtures
          .filter((fixture) => !selectedIdSet.has(fixture.id))
          .map((fixture) => fixture.id),
        sourceHashes: selectedPreparedFixtures.map((prepared) => ({
          fixtureId: prepared.fixture.id,
          sha256: prepared.sourceHash,
        })),
        maximumOutputTokens: LIVE_MAX_OUTPUT_TOKENS,
        maximumNewUsd,
        conservativeReservationUsd,
        conservativeMissionTotalUsd,
      }),
    );
    return;
  }

  if (process.env.TERMS_TRAIL_QUALIFICATION_AUTHORIZED !== "1") {
    throw new Error("The qualification authorization guard is not enabled.");
  }
  if (await pathHasContent(committedSummaryPath)) {
    throw new Error("A committed qualification summary already exists.");
  }
  if (!rerunMode) {
    if (await pathHasContent(localResultPath)) {
      throw new Error(
        "A local qualification result already exists; use the explicitly authorized rerun mode.",
      );
    }
    if (await pathHasContent(runLogPath)) {
      throw new Error(
        "The live run log is not empty; no mixed or repeated run is allowed.",
      );
    }
  }

  const config = loadLiveAiConfig();
  if (
    config.maxCalls !== maximumNewApiRequests ||
    config.maxUsd === undefined ||
    Math.abs(config.maxUsd - maximumNewUsd) > 1e-9
  ) {
    throw new Error(
      `This qualification mode requires exact fresh-process caps of ${maximumNewApiRequests} calls and $${maximumNewUsd.toFixed(2)}.`,
    );
  }
  assertRequestBoundary(selectedPreparedFixtures, config);

  const gitCommitValue = await gitCommit();
  const qualificationCodeFingerprintValue =
    await qualificationCodeFingerprint();
  if (rerunMode) {
    if (!priorAttempt) {
      throw new Error("The authorized rerun has no validated prior attempt.");
    }
    await acquireRerunLock();
    await archivePriorAttempt(priorAttempt);
  }

  const record: QualificationRunRecord = {
    recordVersion: "1",
    qualificationId: rerunMode
      ? "termstrail-gpt-5-6-live-qualification-v2-authorized-rerun"
      : "termstrail-gpt-5-6-live-qualification-v1",
    status: "running",
    gitCommit: gitCommitValue,
    qualificationCodeFingerprint: qualificationCodeFingerprintValue,
    startedAtUtc: new Date().toISOString(),
    requestedModel: "gpt-5.6",
    promptVersion: LIVE_PROMPT_VERSION,
    liveSchemaVersion: LIVE_SCHEMA_VERSION,
    maxOutputTokens: LIVE_MAX_OUTPUT_TOKENS,
    pricing: LIVE_QUALIFICATION_PRICING,
    constraints: {
      maximumApiRequests: MISSION_MAX_API_REQUESTS,
      maximumUsd: MISSION_MAX_USD,
      maximumNewApiRequests,
      maximumNewUsd,
      store: false,
      reasoningEffort: "low",
      retries: 0,
      tools: 0,
      syntheticOnly: true,
    },
    apiRequestCount: priorAttempt ? 1 : 0,
    newApiRequestCount: 0,
    routeRequestCount: priorAttempt ? 1 : 0,
    attemptedFixtureIds: priorAttempt ? [priorAttempt.fixtureId] : [],
    fixtureIds: [],
    skippedFixtureIds: fixtures
      .filter((fixture) => !selectedIdSet.has(fixture.id))
      .map((fixture) => fixture.id),
    skippedFixtureReason: rerunMode
      ? "The first failed request consumed one of five lifetime slots. The complete worksheet remains in the deterministic offline suite; the selected live set preserves the hero, sparse text, native image, and trail-revision paths."
      : undefined,
    exactModelsReturned: priorAttempt ? [priorAttempt.returnedModel] : [],
    fixtures: [],
    heroPass: false,
    estimatedCumulativeCostUsd: priorAttempt?.recomputedEstimateUsd ?? 0,
    knownFailures: priorAttempt
      ? [
          "Attempt 1 stopped after the hero result failed canonical evidence validation; its secret-free evidence is preserved unchanged.",
        ]
      : [],
    priorAttempt,
  };

  let heroSnapshot: DealSnapshot | undefined;
  let heroExtraction: SourceExtraction | undefined;

  try {
    for (const prepared of selectedPreparedFixtures) {
      if (record.estimatedCumulativeCostUsd >= MISSION_MAX_USD) {
        throw new Error("The measured $2 mission stop threshold was reached.");
      }
      if (
        record.apiRequestCount >= MISSION_MAX_API_REQUESTS ||
        record.newApiRequestCount >= maximumNewApiRequests
      ) {
        throw new Error("The mission request boundary was reached.");
      }

      console.log(
        `Starting authorized API request ${record.apiRequestCount + 1}/${MISSION_MAX_API_REQUESTS} for ${prepared.fixture.id}.`,
      );
      record.apiRequestCount += 1;
      record.newApiRequestCount += 1;
      record.routeRequestCount += 1;
      record.attemptedFixtureIds.push(prepared.fixture.id);
      const response = await callRoute(prepared);
      if (!response.liveCallMade || response.cacheHit) {
        throw new Error(
          `Fixture ${prepared.fixture.id} did not make exactly one new live call.`,
        );
      }
      if (response.budget.callsMade !== record.newApiRequestCount) {
        throw new Error(
          `Fixture ${prepared.fixture.id} returned an inconsistent fresh-process call count.`,
        );
      }
      if (response.sourceHash !== prepared.sourceHash) {
        throw new Error(
          `Fixture ${prepared.fixture.id} returned an unexpected source hash.`,
        );
      }
      if (!/^gpt-5\.6(?:$|-)/.test(response.extraction.model)) {
        throw new Error(
          `Fixture ${prepared.fixture.id} returned a model outside the GPT-5.6 family.`,
        );
      }
      const usage = requireUsage(response.usage, prepared.fixture.id);
      const estimatedCostUsd = estimateQualificationCostUsd(usage);
      record.estimatedCumulativeCostUsd = Number(
        (record.estimatedCumulativeCostUsd + estimatedCostUsd).toFixed(8),
      );
      if (record.estimatedCumulativeCostUsd >= MISSION_MAX_USD) {
        throw new Error("The measured $2 mission stop threshold was reached.");
      }
      record.exactModelsReturned.push(response.extraction.model);

      let gates = evaluateFixtureExtraction(
        prepared.fixture,
        response.extraction,
      );
      let snapshot: DealSnapshot | undefined;
      let clarificationDraft: ClarificationDraft | undefined;
      let revision: TrailRevision | undefined;

      if (prepared.fixture.expectedCalculation) {
        snapshot = dealSnapshotSchema.parse(
          reconcileDeal(
            prepared.fixture.id === "hero-composite"
              ? HERO_DEAL
              : COMPLETE_DEAL,
            [prepared.fixture.source],
            [response.extraction],
            {
              snapshotId:
                prepared.fixture.id === "hero-composite"
                  ? "snapshot-live-qualified-hero"
                  : "snapshot-live-qualified-complete",
            },
          ),
        );
        clarificationDraft = clarificationDraftSchema.parse(
          buildClarificationDraft(snapshot, {
            id:
              prepared.fixture.id === "hero-composite"
                ? "draft-live-qualified-hero"
                : "draft-live-qualified-complete",
          }),
        );
        gates = [
          ...gates,
          evaluateExpectedCalculation(
            prepared.fixture.expectedCalculation,
            snapshot,
          ),
        ];
      }

      if (prepared.fixture.id === "hero-composite") {
        if (!snapshot || !clarificationDraft) {
          throw new Error("The hero deterministic artifacts were not created.");
        }
        gates = [...gates, ...heroSpecificGates(snapshot, clarificationDraft)];
        heroSnapshot = snapshot;
        heroExtraction = response.extraction;
      }

      if (prepared.fixture.id === "dealer-response-revision") {
        if (!heroSnapshot || !heroExtraction) {
          throw new Error("The response fixture has no accepted hero trail.");
        }
        snapshot = dealSnapshotSchema.parse(
          reconcileDeal(
            HERO_DEAL,
            [preparedFixtures[0].fixture.source, prepared.fixture.source],
            [heroExtraction, response.extraction],
            { snapshotId: "snapshot-live-qualified-revised" },
          ),
        );
        clarificationDraft = clarificationDraftSchema.parse(
          buildClarificationDraft(snapshot, {
            id: "draft-live-qualified-revised",
          }),
        );
        revision = trailRevisionSchema.parse(
          buildTrailRevision(heroSnapshot, snapshot),
        );
        gates = [
          ...gates,
          ...responseRevisionGates(heroSnapshot, snapshot, revision),
        ];
      }

      const passed = allGatesPassed(gates);
      const fixtureResult: FixtureRunResult = {
        id: prepared.fixture.id,
        category: prepared.fixture.category,
        source: fixtureSourceRecord(prepared),
        returnedModel: response.extraction.model,
        usage,
        estimatedCostUsd,
        gates,
        passed,
        extraction: response.extraction,
        snapshot,
        clarificationDraft,
        revision,
      };
      record.fixtures.push(fixtureResult);

      if (!passed) {
        throw new Error(
          `Fixture ${prepared.fixture.id} failed: ${gates
            .filter((gate) => !gate.passed)
            .map((gate) => `${gate.id}: ${gate.detail}`)
            .join(" ")}`,
        );
      }

      record.fixtureIds.push(prepared.fixture.id);
      if (prepared.fixture.id === "hero-composite") {
        record.heroPass = true;
      }

      console.log(
        `Accepted ${prepared.fixture.id}; cumulative estimated cost $${record.estimatedCumulativeCostUsd.toFixed(6)}.`,
      );
    }

    if (
      record.newApiRequestCount !== maximumNewApiRequests ||
      record.apiRequestCount !== MISSION_MAX_API_REQUESTS
    ) {
      throw new Error(
        "The bounded qualification request record is incomplete.",
      );
    }

    console.log(
      "All transport slots are consumed; verifying unchanged-source cache reuse without permitting another API request.",
    );
    record.routeRequestCount += 1;
    const replay = await callRoute(heroPrepared);
    if (replay.liveCallMade) {
      record.apiRequestCount += 1;
      record.newApiRequestCount += 1;
    }
    const identicalExtraction =
      JSON.stringify(replay.extraction) === JSON.stringify(heroExtraction);
    record.cacheProof = {
      passed:
        replay.cacheHit &&
        !replay.liveCallMade &&
        replay.budget.callsMade === maximumNewApiRequests &&
        identicalExtraction,
      cacheHit: replay.cacheHit,
      liveCallMade: replay.liveCallMade,
      providerCallsAfterReplay: replay.budget.callsMade,
      identicalExtraction,
    };
    if (!record.cacheProof.passed) {
      throw new Error("The unchanged hero request did not prove cache reuse.");
    }

    const heroResult = record.fixtures.find(
      (fixture) => fixture.id === "hero-composite",
    );
    if (
      !heroResult ||
      !heroResult.snapshot ||
      !heroResult.clarificationDraft ||
      !record.heroPass
    ) {
      throw new Error("The accepted hero qualification record is incomplete.");
    }

    const totalUsage = sumLiveUsage([
      ...(priorAttempt ? [priorAttempt.usage] : []),
      ...record.fixtures.map((fixture) => fixture.usage),
    ]);
    record.totalUsage = totalUsage;
    record.exactModelsReturned = [...new Set(record.exactModelsReturned)];
    record.projectedRemaining15FixtureCostUsd = Number(
      (
        (record.estimatedCumulativeCostUsd / record.apiRequestCount) *
        15
      ).toFixed(8),
    );
    record.projectionMethod =
      "Fifteen times the measured mean cost of all five paid mission requests, including the failed first attempt; estimate, not invoice.";
    record.recordedHero = {
      label: "Recorded GPT-5.6 result generated from synthetic data",
      acceptedForRecordedDemo: true,
      source: {
        ...preparedFixtures[0].fixture.source,
        sha256: preparedFixtures[0].sourceHash,
      },
      extraction: heroResult.extraction,
      snapshot: heroResult.snapshot,
      clarificationDraft: heroResult.clarificationDraft,
      model: heroResult.returnedModel,
      usage: heroResult.usage,
      estimatedCostUsd: heroResult.estimatedCostUsd,
    };
    record.status = "passed";
    record.completedAtUtc = new Date().toISOString();
    await writeLocalResult(record);
    console.log(
      `Live qualification passed with ${record.apiRequestCount} API requests and estimated cumulative cost $${record.estimatedCumulativeCostUsd.toFixed(6)}.`,
    );
  } catch (error) {
    record.status = "failed";
    record.completedAtUtc = new Date().toISOString();
    record.knownFailures.push(safeFailure(error));
    try {
      const currentEvidence = await readCurrentRunEvidence();
      record.newApiRequestCount = currentEvidence.apiRequestCount;
      record.apiRequestCount =
        (priorAttempt ? 1 : 0) + currentEvidence.apiRequestCount;
      record.exactModelsReturned = [
        ...(priorAttempt ? [priorAttempt.returnedModel] : []),
        ...currentEvidence.returnedModels,
      ];
      record.estimatedCumulativeCostUsd = Number(
        (
          (priorAttempt?.recomputedEstimateUsd ?? 0) +
          currentEvidence.recomputedCostUsd
        ).toFixed(8),
      );
      record.totalUsage = sumLiveUsage([
        ...(priorAttempt ? [priorAttempt.usage] : []),
        ...currentEvidence.terminalUsages,
      ]);
      if (currentEvidence.unsettledRunCount > 0) {
        record.knownFailures.push(
          `${currentEvidence.unsettledRunCount} started run lacked terminal usage metadata; no automatic retry was made.`,
        );
      }
    } catch {
      record.knownFailures.push(
        "The secret-free current-run log could not be reconciled; no automatic retry was made.",
      );
    }
    if (!(await pathHasContent(localResultPath))) {
      await writeLocalResult(record);
    }
    throw error;
  }
}

main().catch((error: unknown) => {
  console.error(safeFailure(error));
  process.exitCode = 1;
});
