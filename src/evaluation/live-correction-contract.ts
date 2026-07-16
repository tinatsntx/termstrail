import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import fixtureDefinitions from "../../evals/live/fixtures/qualification-fixtures.json";
import { LIVE_MODEL_EXTRACTION_JSON_SCHEMA } from "../live/model-schema";
import { buildResponsesRequest } from "../live/openai-transport";
import { LIVE_EXTRACTION_INSTRUCTIONS } from "../live/prompt";
import { prepareLiveSource } from "../live/source";
import { estimateMaximumLiveCallReservation } from "../providers/openai-provider";
import {
  LIVE_CORRECTION_ID,
  LIVE_CORRECTION_MAX_API_REQUESTS,
  LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
  LIVE_CORRECTION_MAX_USD,
  LIVE_CORRECTION_PURPOSE,
} from "./live-correction";
import { parseLiveQualificationFixtures } from "./live-qualification";
import {
  canonicalJson,
  fingerprintExactFiles,
  sha256Hex,
} from "./provenance-utils";

export const LIVE_CORRECTION_SCHEMA_PATH =
  "evals/live/provenance/qualification-v3-correction-json-schema.json";
export const LIVE_CORRECTION_CONTRACT_PATH =
  "evals/live/provenance/qualification-v3-correction-request-contract.json";
export const LIVE_CORRECTION_APPROVED_CONTRACT_SHA256_ENV =
  "TERMS_TRAIL_APPROVED_CORRECTION_CONTRACT_SHA256";

export const LIVE_CORRECTION_FINGERPRINT_PATHS = [
  "evals/live/fixtures/qualification-fixtures.json",
  LIVE_CORRECTION_SCHEMA_PATH,
  "package-lock.json",
  "package.json",
  "scripts/live-correction-check.ts",
  "scripts/materialize-live-correction.ts",
  "scripts/write-v3-correction-contract.ts",
  "src/app/api/live-extract/route.ts",
  "src/domain/currency.ts",
  "src/domain/schema.ts",
  "src/evaluation/live-correction-contract.ts",
  "src/evaluation/live-correction.ts",
  "src/evaluation/live-qualification.ts",
  "src/evaluation/provenance-utils.ts",
  "src/live/cache.ts",
  "src/live/config.ts",
  "src/live/errors.ts",
  "src/live/evidence.ts",
  "src/live/model-schema.ts",
  "src/live/multipart.ts",
  "src/live/openai-transport.ts",
  "src/live/prompt.ts",
  "src/live/provider-factory.ts",
  "src/live/run-log.ts",
  "src/live/source.ts",
  "src/live/types.ts",
  "src/providers/openai-provider.ts",
] as const;

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const fingerprintFileSchema = z
  .object({
    path: z.string().min(1),
    sha256: sha256Schema,
  })
  .strict();

export const liveCorrectionRequestContractSchema = z
  .object({
    contractVersion: z.literal("1"),
    recordType: z.literal("openai_responses_request_contract"),
    correctionId: z.literal(LIVE_CORRECTION_ID),
    intendedProjectRequestNumber: z.literal(4),
    baseGitCommit: z.string().regex(/^[a-f0-9]{40}$/),
    fixture: z
      .object({
        id: z.literal("vague-payment-message"),
        sourceId: z.string().min(1),
        sourceName: z.string().min(1),
        sourceKind: z.literal("text"),
        sourceSha256: sha256Schema,
        sourceDefinitionPath: z.literal(
          "evals/live/fixtures/qualification-fixtures.json",
        ),
        synthetic: z.literal(true),
      })
      .strict(),
    versions: z
      .object({
        requestedModel: z.literal("gpt-5.6"),
        promptVersion: z.literal("vehicle-quote-evidence-v3"),
        liveSchemaVersion: z.literal("vehicle-quote-evidence-schema-v3"),
      })
      .strict(),
    transport: z
      .object({
        sdk: z.literal("openai"),
        endpoint: z.literal("responses.create"),
        maxRetries: z.literal(0),
        timeoutMs: z.literal(60_000),
        apiRequests: z.literal(1),
      })
      .strict(),
    authorizationBoundary: z
      .object({
        maximumApiRequests: z.literal(LIVE_CORRECTION_MAX_API_REQUESTS),
        maximumUsd: z.literal(LIVE_CORRECTION_MAX_USD),
        maximumOutputTokens: z.literal(LIVE_CORRECTION_MAX_OUTPUT_TOKENS),
        localEstimateNotProviderBillingCeiling: z.literal(true),
        approvedContractSha256RequiredAtExecution: z.literal(true),
      })
      .strict(),
    requestBody: z.record(z.string(), z.unknown()),
    requestIntegrity: z
      .object({
        requestJsonBytes: z.number().int().positive(),
        requestBuilderOrderSha256: sha256Schema,
        requestCanonicalSha256: sha256Schema,
        instructionsCharacters: z.number().int().positive(),
        instructionsSha256: sha256Schema,
        schemaPath: z.literal(LIVE_CORRECTION_SCHEMA_PATH),
        schemaFileSha256: sha256Schema,
        schemaCanonicalJsonSha256: sha256Schema,
        toolsPropertyPresent: z.literal(false),
      })
      .strict(),
    reservation: z
      .object({
        requestUtf8Bytes: z.number().int().positive(),
        framingTokenBuffer: z.literal(512),
        conservativeInputTokenUpperBound: z.number().int().positive(),
        maximumCostUsd: z.number().positive().max(LIVE_CORRECTION_MAX_USD),
      })
      .strict(),
    codeFingerprint: z
      .object({
        algorithm: z.literal("sha256"),
        aggregate: sha256Schema,
        construction: z.string().min(1),
        files: z.array(fingerprintFileSchema).min(1),
      })
      .strict(),
    materializationEvidence: z
      .object({
        oneTimeLockRequired: z.literal(true),
        lockSha256Committed: z.literal(true),
        exactPurposeRunLogSha256Committed: z.literal(true),
        exactStartedSucceededPairRequired: z.literal(true),
        providerResponseIdCommitted: z.literal(false),
      })
      .strict(),
    safety: z
      .object({
        syntheticOnly: z.literal(true),
        storedByProvider: z.literal(false),
        automaticRetries: z.literal(0),
        paidCallsFromCi: z.literal(0),
        apiRequestsMadeToCreateContract: z.literal(0),
        secretsIncluded: z.literal(false),
        providerResponseIdentifiersIncluded: z.literal(false),
        broaderLiveSuiteResumed: z.literal(false),
      })
      .strict(),
  })
  .strict();

export type LiveCorrectionRequestContract = z.infer<
  typeof liveCorrectionRequestContractSchema
>;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function liveCorrectionPlaceholderConfig() {
  return {
    apiKey: "contract-placeholder-never-sent",
    model: "gpt-5.6",
    maxCalls: LIVE_CORRECTION_MAX_API_REQUESTS,
    maxUsd: LIVE_CORRECTION_MAX_USD,
    maxOutputTokens: LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
    runLogPath: ".termstrail/live-runs.jsonl",
  } as const;
}

export function assertLiveCorrectionAuthorizationPin(
  actualContractSha256: string,
  approvedContractSha256: string | undefined,
) {
  assert(
    approvedContractSha256?.trim() === actualContractSha256,
    `The paid correction requires ${LIVE_CORRECTION_APPROVED_CONTRACT_SHA256_ENV} to exactly match the reviewed dry-run contract SHA-256.`,
  );
}

export async function buildLiveCorrectionRequestCandidate() {
  const fixtures = parseLiveQualificationFixtures(fixtureDefinitions);
  const fixture = fixtures.find(
    (candidate) => candidate.id === "vague-payment-message",
  );
  assert(fixture, "The correction fixture is missing.");
  const prepared = await prepareLiveSource({
    source: fixture.source,
    trailSourceCount: 1,
    purpose: LIVE_CORRECTION_PURPOSE,
  });
  const config = liveCorrectionPlaceholderConfig();
  const requestBody = buildResponsesRequest(prepared, config);
  const requestJson = JSON.stringify(requestBody);
  const reservation = estimateMaximumLiveCallReservation(prepared, config);
  return {
    fixture,
    prepared,
    requestBody,
    requestJson,
    reservation,
  };
}

export async function verifyLiveCorrectionRequestContract(
  root: string,
  contractBytes?: Uint8Array,
) {
  const bytes =
    contractBytes ??
    (await readFile(join(root, LIVE_CORRECTION_CONTRACT_PATH)));
  const contract = liveCorrectionRequestContractSchema.parse(
    JSON.parse(Buffer.from(bytes).toString("utf8")),
  );
  const candidate = await buildLiveCorrectionRequestCandidate();
  const schemaBytes = await readFile(join(root, LIVE_CORRECTION_SCHEMA_PATH));
  const schema = JSON.parse(schemaBytes.toString("utf8")) as unknown;
  const contractPaths = contract.codeFingerprint.files.map((file) => file.path);
  const expectedPaths = [...LIVE_CORRECTION_FINGERPRINT_PATHS].sort();
  assert(
    JSON.stringify(contractPaths) === JSON.stringify(expectedPaths),
    "The correction contract fingerprint path set is not exact.",
  );
  const fingerprint = await fingerprintExactFiles(root, contractPaths);

  assert(
    contract.fixture.sourceId === candidate.fixture.source.id &&
      contract.fixture.sourceName === candidate.fixture.source.name &&
      contract.fixture.sourceKind === candidate.fixture.source.kind &&
      contract.fixture.sourceSha256 === candidate.prepared.sourceHash,
    "The correction contract source no longer matches the exact synthetic fixture.",
  );
  assert(
    JSON.stringify(contract.requestBody) === candidate.requestJson,
    "The correction contract request body differs from the current request builder.",
  );
  assert(
    contract.requestIntegrity.requestJsonBytes ===
      Buffer.byteLength(candidate.requestJson, "utf8") &&
      contract.requestIntegrity.requestBuilderOrderSha256 ===
        sha256Hex(candidate.requestJson) &&
      contract.requestIntegrity.requestCanonicalSha256 ===
        sha256Hex(canonicalJson(candidate.requestBody)),
    "The correction contract request hashes or byte count are stale.",
  );
  assert(
    contract.requestIntegrity.instructionsCharacters ===
      LIVE_EXTRACTION_INSTRUCTIONS.length &&
      contract.requestIntegrity.instructionsSha256 ===
        sha256Hex(LIVE_EXTRACTION_INSTRUCTIONS) &&
      contract.requestIntegrity.toolsPropertyPresent ===
        Object.hasOwn(candidate.requestBody, "tools"),
    "The correction contract prompt or tool boundary is stale.",
  );
  assert(
    contract.requestIntegrity.schemaFileSha256 === sha256Hex(schemaBytes) &&
      contract.requestIntegrity.schemaCanonicalJsonSha256 ===
        sha256Hex(canonicalJson(schema)) &&
      canonicalJson(schema) ===
        canonicalJson(LIVE_MODEL_EXTRACTION_JSON_SCHEMA),
    "The correction contract schema hashes are stale.",
  );
  assert(
    JSON.stringify(contract.reservation) ===
      JSON.stringify(candidate.reservation) &&
      contract.reservation.maximumCostUsd < LIVE_CORRECTION_MAX_USD,
    "The correction contract reservation is stale or exceeds the local cap.",
  );
  assert(
    JSON.stringify(fingerprint) === JSON.stringify(contract.codeFingerprint),
    "The correction contract code fingerprint is stale.",
  );

  return {
    contract,
    contractSha256: sha256Hex(bytes),
    requestBuilderOrderSha256:
      contract.requestIntegrity.requestBuilderOrderSha256,
    requestCanonicalSha256: contract.requestIntegrity.requestCanonicalSha256,
    codeFingerprintSha256: contract.codeFingerprint.aggregate,
    ...candidate,
  };
}
