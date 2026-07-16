import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";

import { format } from "prettier";

import {
  LIVE_CORRECTION_ID,
  LIVE_CORRECTION_MAX_API_REQUESTS,
  LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
  LIVE_CORRECTION_MAX_USD,
} from "../src/evaluation/live-correction";
import {
  LIVE_CORRECTION_CONTRACT_PATH,
  LIVE_CORRECTION_FINGERPRINT_PATHS,
  LIVE_CORRECTION_SCHEMA_PATH,
  buildLiveCorrectionRequestCandidate,
  liveCorrectionRequestContractSchema,
} from "../src/evaluation/live-correction-contract";
import {
  canonicalJson,
  fingerprintExactFiles,
  sha256Hex,
} from "../src/evaluation/provenance-utils";
import { LIVE_MODEL_EXTRACTION_JSON_SCHEMA } from "../src/live/model-schema";
import { LIVE_EXTRACTION_INSTRUCTIONS } from "../src/live/prompt";

const execFileAsync = promisify(execFile);
const root = resolve(process.cwd());

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  const { fixture, prepared, requestBody, requestJson, reservation } =
    await buildLiveCorrectionRequestCandidate();
  const schemaDocument = await format(
    JSON.stringify(LIVE_MODEL_EXTRACTION_JSON_SCHEMA),
    { parser: "json" },
  );
  await writeFile(
    resolve(root, LIVE_CORRECTION_SCHEMA_PATH),
    schemaDocument,
    "utf8",
  );
  const codeFingerprint = await fingerprintExactFiles(root, [
    ...LIVE_CORRECTION_FINGERPRINT_PATHS,
  ]);
  assert(
    reservation.maximumCostUsd < LIVE_CORRECTION_MAX_USD,
    "The exact request no longer fits under the correction cap.",
  );
  const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], {
    cwd: root,
  });

  const contract = liveCorrectionRequestContractSchema.parse({
    contractVersion: "1",
    recordType: "openai_responses_request_contract",
    correctionId: LIVE_CORRECTION_ID,
    intendedProjectRequestNumber: 4,
    baseGitCommit: stdout.trim(),
    fixture: {
      id: fixture.id,
      sourceId: fixture.source.id,
      sourceName: fixture.source.name,
      sourceKind: fixture.source.kind,
      sourceSha256: prepared.sourceHash,
      sourceDefinitionPath: "evals/live/fixtures/qualification-fixtures.json",
      synthetic: true,
    },
    versions: {
      requestedModel: "gpt-5.6",
      promptVersion: "vehicle-quote-evidence-v3",
      liveSchemaVersion: "vehicle-quote-evidence-schema-v3",
    },
    transport: {
      sdk: "openai",
      endpoint: "responses.create",
      maxRetries: 0,
      timeoutMs: 60_000,
      apiRequests: 1,
    },
    authorizationBoundary: {
      maximumApiRequests: LIVE_CORRECTION_MAX_API_REQUESTS,
      maximumUsd: LIVE_CORRECTION_MAX_USD,
      maximumOutputTokens: LIVE_CORRECTION_MAX_OUTPUT_TOKENS,
      localEstimateNotProviderBillingCeiling: true,
      approvedContractSha256RequiredAtExecution: true,
    },
    requestBody,
    requestIntegrity: {
      requestJsonBytes: Buffer.byteLength(requestJson, "utf8"),
      requestBuilderOrderSha256: sha256Hex(requestJson),
      requestCanonicalSha256: sha256Hex(canonicalJson(requestBody)),
      instructionsCharacters: LIVE_EXTRACTION_INSTRUCTIONS.length,
      instructionsSha256: sha256Hex(LIVE_EXTRACTION_INSTRUCTIONS),
      schemaPath: LIVE_CORRECTION_SCHEMA_PATH,
      schemaFileSha256: sha256Hex(schemaDocument),
      schemaCanonicalJsonSha256: sha256Hex(
        canonicalJson(LIVE_MODEL_EXTRACTION_JSON_SCHEMA),
      ),
      toolsPropertyPresent: Object.hasOwn(requestBody, "tools"),
    },
    reservation,
    codeFingerprint,
    materializationEvidence: {
      oneTimeLockRequired: true,
      lockSha256Committed: true,
      exactPurposeRunLogSha256Committed: true,
      exactStartedSucceededPairRequired: true,
      providerResponseIdCommitted: false,
    },
    safety: {
      syntheticOnly: true,
      storedByProvider: false,
      automaticRetries: 0,
      paidCallsFromCi: 0,
      apiRequestsMadeToCreateContract: 0,
      secretsIncluded: false,
      providerResponseIdentifiersIncluded: false,
      broaderLiveSuiteResumed: false,
    },
  });
  const contractDocument = await format(JSON.stringify(contract), {
    parser: "json",
  });
  await writeFile(
    resolve(root, LIVE_CORRECTION_CONTRACT_PATH),
    contractDocument,
    "utf8",
  );
  console.log(
    `Wrote the zero-call v3 correction request contract: ${Buffer.byteLength(requestJson, "utf8")} UTF-8 bytes, ${reservation.maximumCostUsd.toFixed(8)} conservative USD reservation.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Contract failed.");
  process.exitCode = 1;
});
