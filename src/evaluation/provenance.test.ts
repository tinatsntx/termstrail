import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  LIVE_CORRECTION_CONTRACT_PATH,
  verifyLiveCorrectionRequestContract,
} from "./live-correction-contract";
import { parseLiveQualificationFixtures } from "./live-qualification";

const root = process.cwd();

interface FingerprintFile {
  path: string;
  sha256: string;
  snapshotPath?: string;
}

interface QualificationContract {
  contractVersion: string;
  qualificationId: string;
  appliesToRecordedRequestNumbers: number[];
  qualificationCodeFingerprint: {
    aggregate: string;
    files: FingerprintFile[];
  };
  request: {
    transport: { maxRetries: number; timeoutMs: number };
    body: {
      model: string;
      store: boolean;
      stream: boolean;
      instructions: string;
      reasoning: { effort: string };
      max_output_tokens: number;
      truncation: string;
      absentProperties: string[];
      textFormat: {
        type: string;
        name: string;
        description: string;
        strict: boolean;
        schemaPath: string;
        schemaFileSha256: string;
        schemaCanonicalJsonSha256: string;
      };
    };
    integrity: {
      instructionsCharacters: number;
      instructionsSha256: string;
      canonicalization: string;
    };
  };
  recordedRequests: Array<{
    requestNumber: number;
    fixtureId: string;
    sourcePrompt: string;
    sourceHash: string;
    assetPath?: string;
    requestJsonBytes: number;
    requestBuilderOrderSha256: string;
    requestCanonicalSha256: string;
  }>;
  versions: { promptVersion: string; liveSchemaVersion: string };
}

interface VoiceContract {
  contractVersion: string;
  request: {
    model: string;
    voice: string;
    input: string;
    instructions: string;
    response_format: string;
    speed: number;
  };
  requestIntegrity: {
    requestBuilderOrderSha256: string;
    requestCanonicalSha256: string;
    inputCharacters: number;
    inputSha256: string;
    instructionsSha256: string;
  };
  transport: { maxRetries: number; timeoutMs: number; apiRequests: number };
  sourceProvenance: {
    narrationDocumentPath: string;
    historicalRequestDocumentSha256: string;
    historicalRequestScriptSha256: string;
  };
  responseEvidence: {
    rawResponseSha256: string;
    rawDurationSeconds: number;
    targetDurationSeconds: number;
    localRecoveryApiRequests: number;
    localRecoveryReason: string;
  };
  billing: {
    providerUsageReturned: boolean;
    exactCostAvailable: boolean;
    authorizationCapUsd: number;
  };
  safety: {
    disclosureRequired: boolean;
    additionalProviderCallsRequiredForVerification: number;
  };
}

async function readJson<T>(path: string) {
  return JSON.parse(await readFile(join(root, path), "utf8")) as T;
}

function sha256(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

function sortObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortObjectKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [
          key,
          sortObjectKeys((value as Record<string, unknown>)[key]),
        ]),
    );
  }
  return value;
}

function extractNarration(document: string) {
  return document
    .split(/\r?\n/)
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .filter((cells) => /^\d+:\d+–\d+:\d+$/.test(cells[0] ?? "") && cells[2])
    .map((cells) => cells[2]!.replace(/^“|”$/g, ""))
    .join("\n\n");
}

describe("recorded provider request provenance", () => {
  it("reconstructs the exact qualification-v2 source fingerprint", async () => {
    const contract = await readJson<QualificationContract>(
      "evals/live/provenance/qualification-v2-request-contract.json",
    );
    const promptSnapshot = await readFile(
      join(
        root,
        "evals/live/provenance/qualification-v2-source/src/live/prompt.ts.snapshot",
      ),
      "utf8",
    );
    const promptMatch = promptSnapshot.match(
      /LIVE_EXTRACTION_INSTRUCTIONS = `([\s\S]*?)`;/,
    );
    expect(promptMatch?.[1]).toBe(contract.request.body.instructions);
    const orderedPaths = contract.qualificationCodeFingerprint.files.map(
      (file) => file.path,
    );
    expect(orderedPaths).toEqual([...orderedPaths].sort());

    const digest = createHash("sha256");
    for (const file of contract.qualificationCodeFingerprint.files) {
      const bytes = await readFile(join(root, file.snapshotPath ?? file.path));
      expect(sha256(bytes), file.path).toBe(file.sha256);
      digest.update(file.path);
      digest.update("\0");
      digest.update(bytes);
      digest.update("\0");
    }

    expect(digest.digest("hex")).toBe(
      contract.qualificationCodeFingerprint.aggregate,
    );

    const summary = await readJson<{
      qualificationId: string;
      qualificationCodeFingerprint: string;
      requests: Array<{ requestNumber: number }>;
      liveRunContract: {
        promptVersion: string;
        liveSchemaVersion: string;
        retries: number;
        tools: number;
      };
    }>("evals/live/qualification-summary.json");
    expect(summary.qualificationId).toBe(contract.qualificationId);
    expect(summary.qualificationCodeFingerprint).toBe(
      contract.qualificationCodeFingerprint.aggregate,
    );
    expect(contract.appliesToRecordedRequestNumbers).toEqual([2, 3]);
    expect(summary.requests.map((request) => request.requestNumber)).toEqual([
      1, 2, 3, 4,
    ]);
    expect(
      summary.requests
        .filter((request) =>
          contract.appliesToRecordedRequestNumbers.includes(
            request.requestNumber,
          ),
        )
        .map((request) => request.requestNumber),
    ).toEqual([2, 3]);
    expect(summary.liveRunContract).toMatchObject({
      promptVersion: contract.versions.promptVersion,
      liveSchemaVersion: contract.versions.liveSchemaVersion,
      retries: contract.request.transport.maxRetries,
      tools: 0,
    });
  });

  it("reconstructs both canonical qualification-v2 request bodies", async () => {
    const contract = await readJson<QualificationContract>(
      "evals/live/provenance/qualification-v2-request-contract.json",
    );
    const schemaBytes = await readFile(
      join(root, contract.request.body.textFormat.schemaPath),
    );
    expect(sha256(schemaBytes)).toBe(
      contract.request.body.textFormat.schemaFileSha256,
    );
    const schema = JSON.parse(schemaBytes.toString("utf8")) as object;
    expect(sha256(JSON.stringify(sortObjectKeys(schema)))).toBe(
      contract.request.body.textFormat.schemaCanonicalJsonSha256,
    );
    expect(contract.request.body.instructions).toHaveLength(
      contract.request.integrity.instructionsCharacters,
    );
    expect(sha256(contract.request.body.instructions)).toBe(
      contract.request.integrity.instructionsSha256,
    );
    const fixtureRecord = await readJson<unknown>(
      "evals/live/fixtures/qualification-fixtures.json",
    );
    const fixtures = parseLiveQualificationFixtures(fixtureRecord);

    for (const recorded of contract.recordedRequests) {
      const fixture = fixtures.find(
        (candidate) => candidate.id === recorded.fixtureId,
      );
      expect(fixture, recorded.fixtureId).toBeDefined();
      if (!fixture) continue;

      const content: Array<Record<string, unknown>> = [
        { type: "input_text", text: recorded.sourcePrompt },
      ];
      if (recorded.assetPath) {
        const bytes = await readFile(join(root, recorded.assetPath));
        expect(sha256(bytes)).toBe(recorded.sourceHash);
        content.push({
          type: "input_file",
          filename: basename(recorded.assetPath),
          file_data: `data:${fixture.source.mimeType};base64,${bytes.toString("base64")}`,
          detail: "high",
        });
      } else {
        expect(sha256(fixture.source.content)).toBe(recorded.sourceHash);
        content.push({ type: "input_text", text: fixture.source.content });
      }

      const request = {
        model: contract.request.body.model,
        store: contract.request.body.store,
        stream: contract.request.body.stream,
        instructions: contract.request.body.instructions,
        input: [{ role: "user", content }],
        reasoning: contract.request.body.reasoning,
        max_output_tokens: contract.request.body.max_output_tokens,
        truncation: contract.request.body.truncation,
        text: {
          format: {
            type: contract.request.body.textFormat.type,
            name: contract.request.body.textFormat.name,
            description: contract.request.body.textFormat.description,
            strict: contract.request.body.textFormat.strict,
            schema,
          },
        },
      };
      const serialized = JSON.stringify(request);
      expect(contract.request.body.absentProperties).toEqual(["tools"]);
      expect(request).not.toHaveProperty("tools");
      expect(Buffer.byteLength(serialized), recorded.fixtureId).toBe(
        recorded.requestJsonBytes,
      );
      expect(sha256(serialized), recorded.fixtureId).toBe(
        recorded.requestBuilderOrderSha256,
      );
      expect(
        sha256(JSON.stringify(sortObjectKeys(request))),
        recorded.fixtureId,
      ).toBe(recorded.requestCanonicalSha256);
    }

    const summary = await readJson<{
      requests: Array<{
        requestNumber: number;
        fixtureId: string;
        usage: Record<string, number>;
        estimatedCostUsd: number;
        gates: Array<{ passed: boolean }>;
      }>;
    }>("evals/live/qualification-summary.json");
    const hero = await readJson<{
      source: { sha256: string };
      run: {
        requestedModel: string;
        promptVersion: string;
        liveSchemaVersion: string;
        usage: Record<string, number>;
        estimatedCostUsd: number;
      };
      gates: Array<{ passed: boolean }>;
    }>("evals/live/recorded-hero-result.json");
    const recordedHeroRequest = summary.requests.find(
      (request) => request.requestNumber === 2,
    );
    expect(recordedHeroRequest).toMatchObject({
      fixtureId: "hero-composite",
      usage: hero.run.usage,
      estimatedCostUsd: hero.run.estimatedCostUsd,
    });
    expect(recordedHeroRequest?.gates.every((gate) => gate.passed)).toBe(true);
    expect(hero.source.sha256).toBe(contract.recordedRequests[0]?.sourceHash);
    expect(hero.run).toMatchObject({
      requestedModel: contract.request.body.model,
      promptVersion: contract.versions.promptVersion,
      liveSchemaVersion: contract.versions.liveSchemaVersion,
    });
  });

  it("reconstructs the exact zero-call v3 correction request contract", async () => {
    const verified = await verifyLiveCorrectionRequestContract(root);

    expect(verified.contract.fixture).toMatchObject({
      id: "vague-payment-message",
      sourceSha256: verified.prepared.sourceHash,
      synthetic: true,
    });
    expect(verified.contract.requestBody).toMatchObject({
      model: "gpt-5.6",
      store: false,
      stream: false,
      reasoning: { effort: "low" },
      max_output_tokens: 512,
      truncation: "disabled",
    });
    expect(verified.contract.requestBody).not.toHaveProperty("tools");
    expect(Buffer.byteLength(verified.requestJson, "utf8")).toBe(12_151);
    expect(verified.reservation).toEqual({
      requestUtf8Bytes: 12_151,
      framingTokenBuffer: 512,
      conservativeInputTokenUpperBound: 12_663,
      maximumCostUsd: 0.09450375,
    });
    expect(verified.contract.safety).toMatchObject({
      apiRequestsMadeToCreateContract: 0,
      storedByProvider: false,
      automaticRetries: 0,
      paidCallsFromCi: 0,
      providerResponseIdentifiersIncluded: false,
      broaderLiveSuiteResumed: false,
    });
    expect(verified.contract.transport).toEqual({
      sdk: "openai",
      endpoint: "responses.create",
      maxRetries: 0,
      timeoutMs: 60_000,
      apiRequests: 1,
    });
    expect(
      verified.contract.codeFingerprint.files.map((file) => file.path),
    ).toEqual(
      [...verified.contract.codeFingerprint.files]
        .map((file) => file.path)
        .sort(),
    );
    const serialized = await readFile(
      join(root, LIVE_CORRECTION_CONTRACT_PATH),
      "utf8",
    );
    expect(sha256(serialized)).toBe(verified.contractSha256);
    expect(serialized).not.toContain("OPENAI_API_KEY");
    expect(serialized).not.toMatch(/sk-[A-Za-z0-9_-]{16,}/);
    expect(serialized).not.toContain("responseId");
  });

  it("reconstructs the one-call OpenAI voice request without a provider call", async () => {
    const contract = await readJson<VoiceContract>(
      "evals/live/provenance/openai-voice-request-contract.json",
    );
    const narrationDocument = await readFile(
      join(root, contract.sourceProvenance.narrationDocumentPath),
      "utf8",
    );
    const narration = extractNarration(narrationDocument);

    expect(narration).toBe(contract.request.input);
    expect(narration).toHaveLength(contract.requestIntegrity.inputCharacters);
    expect(sha256(narration)).toBe(contract.requestIntegrity.inputSha256);
    expect(sha256(contract.request.instructions)).toBe(
      contract.requestIntegrity.instructionsSha256,
    );
    expect(sha256(JSON.stringify(contract.request))).toBe(
      contract.requestIntegrity.requestBuilderOrderSha256,
    );
    expect(sha256(JSON.stringify(sortObjectKeys(contract.request)))).toBe(
      contract.requestIntegrity.requestCanonicalSha256,
    );
    expect(contract.transport).toEqual({
      maxRetries: 0,
      timeoutMs: 120000,
      apiRequests: 1,
      sdk: "openai",
    });
    expect(contract.safety).toMatchObject({
      disclosureRequired: true,
      additionalProviderCallsRequiredForVerification: 0,
    });

    const manifest = await readJson<{
      narration: {
        model: string;
        voice: string;
        apiRequests: number;
        localRecoveryApiRequests: number;
        localRecoveryReason: string;
        requestDocumentSha256: string;
        requestScriptSha256: string;
        inputCharacters: number;
        rawDurationSeconds: number;
        targetDurationSeconds: number;
        rawResponseSha256: string;
        inputSha256: string;
        billing: {
          providerUsageReturned: boolean;
          exactCostAvailable: boolean;
          authorizationCapUsd: number;
        };
      };
    }>("public/submission/video-manifest.json");
    expect(manifest.narration).toMatchObject({
      model: contract.request.model,
      voice: contract.request.voice,
      apiRequests: contract.transport.apiRequests,
      localRecoveryApiRequests:
        contract.responseEvidence.localRecoveryApiRequests,
      localRecoveryReason: contract.responseEvidence.localRecoveryReason,
      requestDocumentSha256:
        contract.sourceProvenance.historicalRequestDocumentSha256,
      requestScriptSha256:
        contract.sourceProvenance.historicalRequestScriptSha256,
      inputCharacters: contract.requestIntegrity.inputCharacters,
      rawDurationSeconds: contract.responseEvidence.rawDurationSeconds,
      targetDurationSeconds: contract.responseEvidence.targetDurationSeconds,
      rawResponseSha256: contract.responseEvidence.rawResponseSha256,
      inputSha256: contract.requestIntegrity.inputSha256,
      billing: {
        providerUsageReturned: contract.billing.providerUsageReturned,
        exactCostAvailable: contract.billing.exactCostAvailable,
        authorizationCapUsd: contract.billing.authorizationCapUsd,
      },
    });

    const serialized = JSON.stringify({ contract });
    expect(serialized).not.toContain("OPENAI_API_KEY");
    expect(serialized).not.toMatch(/sk-[A-Za-z0-9_-]{16,}/);
    expect(serialized).not.toContain("responseId");
  });
});
