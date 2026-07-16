import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import fixtureDefinitions from "../evals/live/fixtures/qualification-fixtures.json";
import {
  clarificationDraftSchema,
  dealSnapshotSchema,
  sourceExtractionSchema,
} from "../src/domain/schema";
import {
  estimateQualificationCostUsd,
  LIVE_QUALIFICATION_PRICING,
  parseLiveQualificationFixtures,
  sumLiveUsage,
} from "../src/evaluation/live-qualification";
import {
  LIVE_PROMPT_VERSION,
  LIVE_SCHEMA_VERSION,
} from "../src/live/model-schema";
import type { LiveTokenUsage } from "../src/live/types";

const root = resolve(process.cwd());
const localResultPath = resolve(
  root,
  ".termstrail/live-qualification-result.json",
);
const currentRunLogPath = resolve(root, ".termstrail/live-runs.jsonl");
const priorRunLogPath = resolve(root, ".termstrail/live-runs-attempt-1.jsonl");
const summaryPath = resolve(root, "evals/live/qualification-summary.json");
const recordedHeroPath = resolve(root, "evals/live/recorded-hero-result.json");

interface RunLogRecord {
  timestamp: string;
  purpose: string;
  event: "started" | "succeeded" | "failed";
  requestedModel: string;
  returnedModel?: string;
  errorCode?: string;
  usage?: LiveTokenUsage;
  estimatedCostUsd?: number;
}

type TerminalRunLogRecord = RunLogRecord & {
  returnedModel: string;
  usage: LiveTokenUsage;
};

interface FixtureResult {
  id: string;
  category: string;
  source: {
    sha256: string;
  };
  returnedModel: string;
  usage: LiveTokenUsage;
  estimatedCostUsd: number;
  gates: Array<{ id: string; passed: boolean; detail: string }>;
  passed: boolean;
  extraction: unknown;
  snapshot?: unknown;
  clarificationDraft?: unknown;
}

interface LocalQualificationResult {
  qualificationId: string;
  status: "failed";
  gitCommit: string;
  qualificationCodeFingerprint: string;
  startedAtUtc: string;
  completedAtUtc: string;
  requestedModel: "gpt-5.6";
  promptVersion: string;
  liveSchemaVersion: string;
  maxOutputTokens: number;
  apiRequestCount: 3;
  newApiRequestCount: 2;
  attemptedFixtureIds: string[];
  fixtureIds: string[];
  heroPass: true;
  fixtures: FixtureResult[];
  knownFailures: string[];
  priorAttempt: {
    recordedEstimateUsd: number;
    recomputedEstimateUsd: number;
    resultSha256: string;
    runLogSha256: string;
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function readJsonLines(path: string) {
  return (await readFile(path, { encoding: "utf8" }))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line) as RunLogRecord);
}

function terminalFor(
  records: RunLogRecord[],
  purpose: string,
): TerminalRunLogRecord {
  const matches = records.filter(
    (record) => record.purpose === purpose && record.event !== "started",
  );
  assert(matches.length === 1, `Expected one terminal record for ${purpose}.`);
  const terminal = matches[0];
  assert(
    terminal?.returnedModel && terminal.usage,
    `Terminal record for ${purpose} is missing model or usage.`,
  );
  return terminal as TerminalRunLogRecord;
}

async function main() {
  const localResult = JSON.parse(
    await readFile(localResultPath, { encoding: "utf8" }),
  ) as LocalQualificationResult;
  assert(
    localResult.status === "failed" &&
      localResult.apiRequestCount === 3 &&
      localResult.newApiRequestCount === 2 &&
      localResult.heroPass,
    "The local result is not the stopped three-request mission record.",
  );
  assert(
    localResult.attemptedFixtureIds.join(",") ===
      "hero-composite,hero-composite,vague-payment-message" &&
      localResult.fixtureIds.join(",") === "hero-composite",
    "The attempted and accepted fixture ids are unexpected.",
  );

  const hero = localResult.fixtures.find(
    (fixture) => fixture.id === "hero-composite",
  );
  const vague = localResult.fixtures.find(
    (fixture) => fixture.id === "vague-payment-message",
  );
  assert(hero?.passed, "The hero outcome is unexpected.");
  assert(vague && !vague.passed, "The vague-message outcome is unexpected.");
  assert(
    hero.gates.every((gate) => gate.passed),
    "The recorded hero has a failed qualification gate.",
  );
  const heroExtraction = sourceExtractionSchema.parse(hero.extraction);
  const heroSnapshot = dealSnapshotSchema.parse(hero.snapshot);
  const heroDraft = clarificationDraftSchema.parse(hero.clarificationDraft);

  const fixtures = parseLiveQualificationFixtures(fixtureDefinitions);
  const heroFixture = fixtures.find(
    (fixture) => fixture.id === "hero-composite",
  );
  assert(heroFixture, "The committed hero fixture is missing.");

  const priorRecords = await readJsonLines(priorRunLogPath);
  const currentRecords = await readJsonLines(currentRunLogPath);
  const priorTerminal = terminalFor(
    priorRecords,
    "live-qualification-hero-composite",
  );
  const currentHeroTerminal = terminalFor(
    currentRecords,
    "live-qualification-hero-composite",
  );
  const vagueTerminal = terminalFor(
    currentRecords,
    "live-qualification-vague-payment-message",
  );
  assert(
    priorTerminal.event === "failed" &&
      priorTerminal.errorCode === "invalid_evidence_references" &&
      currentHeroTerminal.event === "succeeded" &&
      vagueTerminal.event === "succeeded",
    "The provider terminal outcomes are unexpected.",
  );

  const requests = [
    {
      requestNumber: 1,
      fixtureId: "hero-composite",
      providerOutcome: "failed",
      evaluationOutcome: "not_evaluated",
      completedAtUtc: priorTerminal.timestamp,
      requestedModel: priorTerminal.requestedModel,
      returnedModel: priorTerminal.returnedModel,
      usage: priorTerminal.usage,
      recordedEstimateUsd: priorTerminal.estimatedCostUsd,
      recomputedEstimateUsd: estimateQualificationCostUsd(priorTerminal.usage),
      failureCode: priorTerminal.errorCode,
      acceptedForRecordedDemo: false,
    },
    {
      requestNumber: 2,
      fixtureId: hero.id,
      providerOutcome: "succeeded",
      evaluationOutcome: "passed",
      completedAtUtc: currentHeroTerminal.timestamp,
      requestedModel: currentHeroTerminal.requestedModel,
      returnedModel: currentHeroTerminal.returnedModel,
      usage: currentHeroTerminal.usage,
      estimatedCostUsd: estimateQualificationCostUsd(currentHeroTerminal.usage),
      gates: hero.gates,
      unsupportedOrHallucinatedClaims: 0,
      acceptedForRecordedDemo: true,
    },
    {
      requestNumber: 3,
      fixtureId: vague.id,
      providerOutcome: "succeeded",
      evaluationOutcome: "failed",
      completedAtUtc: vagueTerminal.timestamp,
      requestedModel: vagueTerminal.requestedModel,
      returnedModel: vagueTerminal.returnedModel,
      usage: vagueTerminal.usage,
      estimatedCostUsd: estimateQualificationCostUsd(vagueTerminal.usage),
      gates: vague.gates,
      unsupportedOrHallucinatedClaims: 0,
      knownFailure:
        "The supported monthly-payment and down-payment claims carried their source conditions but omitted amountCents.",
      acceptedForRecordedDemo: false,
    },
  ];

  const usages = requests.map((request) => request.usage);
  const totalUsage = sumLiveUsage(usages);
  const estimatedCumulativeCostUsd = Number(
    requests
      .reduce(
        (total, request) => total + estimateQualificationCostUsd(request.usage),
        0,
      )
      .toFixed(8),
  );

  const recordedHero = {
    recordVersion: "1",
    label: "Recorded GPT-5.6 result generated from synthetic data",
    acceptedForRecordedDemo: true,
    generatedFromNewLiveRequestOnPageLoad: false,
    qualificationContext: {
      overallMissionStatus: "stopped_on_additional_fixture_failure",
      heroPassed: true,
      requestNumber: 2,
    },
    source: {
      document: heroFixture.source,
      assetFile: heroFixture.assetFile,
      sha256: hero.source.sha256,
      pageCount: heroFixture.pageCount,
    },
    expectedGroundTruth: {
      allowedFields: heroFixture.allowedFields,
      forbiddenFields: heroFixture.forbiddenFields,
      requiredClaims: heroFixture.requiredClaims,
      expectedCalculation: heroFixture.expectedCalculation,
    },
    run: {
      completedAtUtc: currentHeroTerminal.timestamp,
      requestedModel: localResult.requestedModel,
      returnedModel: hero.returnedModel,
      promptVersion: localResult.promptVersion,
      liveSchemaVersion: localResult.liveSchemaVersion,
      usage: hero.usage,
      estimatedCostUsd: estimateQualificationCostUsd(hero.usage),
      pricing: LIVE_QUALIFICATION_PRICING,
    },
    gates: hero.gates,
    extraction: heroExtraction,
    snapshot: heroSnapshot,
    clarificationDraft: heroDraft,
  };

  const summary = {
    recordVersion: "1",
    qualificationId: localResult.qualificationId,
    status: "stopped_on_additional_fixture_failure",
    gitCommit: localResult.gitCommit,
    qualificationCodeFingerprint: localResult.qualificationCodeFingerprint,
    startedAtUtc: localResult.startedAtUtc,
    completedAtUtc: localResult.completedAtUtc,
    requestedModel: localResult.requestedModel,
    exactModelsReturned: ["gpt-5.6-sol"],
    liveRunContract: {
      promptVersion: localResult.promptVersion,
      liveSchemaVersion: localResult.liveSchemaVersion,
      maxOutputTokens: localResult.maxOutputTokens,
      store: false,
      reasoningEffort: "low",
      retries: 0,
      tools: 0,
      syntheticOnly: true,
    },
    missionBoundary: {
      maximumApiRequests: 5,
      actualApiRequests: 3,
      remainingUnspentApiRequests: 2,
      maximumUsd: 2,
    },
    pricing: LIVE_QUALIFICATION_PRICING,
    requests,
    totalUsage,
    estimatedCumulativeCostUsd,
    projectedRemaining15FixtureCostUsd: Number(
      ((estimatedCumulativeCostUsd / requests.length) * 15).toFixed(8),
    ),
    projectionMethod:
      "Fifteen times the measured mean cost of the three paid mission requests; estimate, not invoice.",
    heroPass: true,
    additionalFixtureResults: [
      { fixtureId: "vague-payment-message", status: "failed" },
      {
        fixtureId: "conditional-incentive-image",
        status: "not_run_after_failure",
      },
      {
        fixtureId: "dealer-response-revision",
        status: "not_run_after_failure",
      },
      { fixtureId: "complete-worksheet", status: "offline_only" },
    ],
    schemaValidity: {
      acceptedHero: true,
      vagueMessage: true,
    },
    evidenceReferenceValidity: {
      acceptedHero: true,
      vagueMessage: true,
    },
    unsupportedOrHallucinatedClaims: 0,
    cacheReplay: "not_run_after_failure",
    knownFailures: localResult.knownFailures,
    recordedHero: {
      acceptedForRecordedDemo: true,
      path: "evals/live/recorded-hero-result.json",
    },
    localCorrectionAfterStop: {
      promptVersion: LIVE_PROMPT_VERSION,
      liveSchemaVersion: LIVE_SCHEMA_VERSION,
      description:
        "Monetary evidence fields can no longer select the non-monetary Structured Output branch, and the prompt requires cents for informational currency claims.",
      liveVerified: false,
    },
    immutableAttempt1Evidence: localResult.priorAttempt,
  };

  await Promise.all([
    writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8"),
    writeFile(
      recordedHeroPath,
      `${JSON.stringify(recordedHero, null, 2)}\n`,
      "utf8",
    ),
  ]);
  console.log(
    `Recorded ${requests.length} paid requests; hero accepted, cumulative estimate $${estimatedCumulativeCostUsd.toFixed(8)}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Record failed.");
  process.exitCode = 1;
});
