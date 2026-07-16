import type { ResponseCreateParamsNonStreaming } from "openai/resources/responses/responses";
import { describe, expect, it } from "vitest";

import { reconcileDeal } from "../domain/reconcile";
import type { SourceDocument, SourceExtraction } from "../domain/schema";
import {
  canonicalDeal,
  canonicalExtractions,
  canonicalSources,
} from "../fixtures/canonical";
import {
  MemoryLiveExtractionCache,
  type LiveExtractionCache,
} from "../live/cache";
import type { LiveAiConfig } from "../live/config";
import { LiveExtractionError } from "../live/errors";
import {
  liveModelExtractionSchema,
  type LiveModelExtraction,
} from "../live/model-schema";
import type { ResponsesTransport } from "../live/openai-transport";
import {
  MemoryLiveRunLog,
  type LiveRunLog,
  type LiveRunRecord,
} from "../live/run-log";
import { prepareLiveSource } from "../live/source";
import type { LiveTransportResponse } from "../live/types";
import {
  estimateMaximumLiveCallReservation,
  estimateLiveUsageCostUsd,
  OpenAIExtractionProvider,
} from "./openai-provider";

const config: LiveAiConfig = {
  apiKey: "local-test-key-never-sent",
  model: "gpt-5.6",
  maxCalls: 1,
  maxOutputTokens: 2_500,
  runLogPath: ".termstrail/test-live-runs.jsonl",
};

const imageBytes = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const emptyPayload = liveModelExtractionSchema.parse({
  claims: [],
  clarificationPoints: [],
});

function syntheticTextSource(id: string, content = `SYNTHETIC source ${id}`) {
  return {
    id,
    name: `${id}.txt`,
    kind: "text" as const,
    mimeType: "text/plain",
    locatorLabel: "Pasted text",
    content,
    synthetic: true,
  } satisfies SourceDocument;
}

function sourceNeutralPayload(extraction: SourceExtraction) {
  return liveModelExtractionSchema.parse({
    claims: extraction.claims.map((claim) => ({
      field: claim.field,
      label: claim.label,
      value: claim.value,
      amountCents: claim.amountCents ?? null,
      polarity: claim.polarity,
      arithmeticRole: claim.arithmeticRole,
      locator: {
        label: claim.locator.label,
        page: claim.locator.page ?? null,
      },
      excerpt: claim.excerpt,
      confidence: claim.confidence,
      condition: claim.condition ?? null,
      unresolved: claim.unresolved,
    })),
    clarificationPoints: extraction.clarificationPoints,
  });
}

function completedResponse(
  payload: LiveModelExtraction,
): LiveTransportResponse {
  return {
    responseId: "resp_synthetic_offline_test",
    returnedModel: "gpt-5.6-sol",
    status: "completed",
    outputText: JSON.stringify(payload),
    usage: {
      inputTokens: 1_000,
      cachedInputTokens: 100,
      cacheWriteTokens: 0,
      outputTokens: 500,
      reasoningTokens: 50,
      totalTokens: 1_500,
    },
  };
}

class FakeTransport implements ResponsesTransport {
  calls = 0;
  readonly requests: ResponseCreateParamsNonStreaming[] = [];

  constructor(
    private readonly response: LiveTransportResponse,
    private readonly beforeResponse?: () => Promise<void>,
  ) {}

  async create(request: ResponseCreateParamsNonStreaming) {
    this.calls += 1;
    this.requests.push(request);
    await this.beforeResponse?.();
    return structuredClone(this.response);
  }
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function expectCode(
  promise: Promise<unknown>,
  code: LiveExtractionError["code"],
) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe("bounded OpenAI extraction provider", () => {
  it("accounts for cached input, cache writes, and output using the dated rates", () => {
    expect(
      estimateLiveUsageCostUsd({
        inputTokens: 1_000,
        cachedInputTokens: 100,
        cacheWriteTokens: 100,
        outputTokens: 500,
        reasoningTokens: 50,
        totalTokens: 1_500,
      }),
    ).toBe(0.019675);
  });

  it("reserves against the complete serialized request plus framing", async () => {
    const source: SourceDocument = {
      id: "source-live-reservation",
      name: "synthetic-reservation.txt",
      kind: "text",
      mimeType: "text/plain",
      locatorLabel: "Pasted text",
      content: "Synthetic payment: $625 if approved.",
      synthetic: true,
    };
    const prepared = await prepareLiveSource({ source });
    const reservation = estimateMaximumLiveCallReservation(prepared, {
      ...config,
      maxOutputTokens: 512,
    });

    expect(reservation.requestUtf8Bytes).toBeGreaterThan(source.content.length);
    expect(reservation.conservativeInputTokenUpperBound).toBe(
      reservation.requestUtf8Bytes + reservation.framingTokenBuffer,
    );
    expect(reservation.maximumCostUsd).toBeGreaterThan(0);
  });

  it("runs the canonical synthetic source through structured extraction, reconciliation, and cache", async () => {
    const payload = sourceNeutralPayload(canonicalExtractions[0]);
    const transport = new FakeTransport(completedResponse(payload));
    const cache = new MemoryLiveExtractionCache();
    const runLog = new MemoryLiveRunLog();
    const provider = new OpenAIExtractionProvider(
      config,
      transport,
      cache,
      runLog,
    );

    const first = await provider.extractWithMetadata({
      source: canonicalSources[0],
      bytes: imageBytes,
      trailSourceCount: 3,
      purpose: "offline transport verification",
    });
    const unchanged = await provider.extractWithMetadata({
      source: canonicalSources[0],
      bytes: imageBytes,
      trailSourceCount: 3,
      purpose: "offline transport verification",
    });

    expect(first.cacheHit).toBe(false);
    expect(first.liveCallMade).toBe(true);
    expect(unchanged.cacheHit).toBe(true);
    expect(unchanged.liveCallMade).toBe(false);
    expect(transport.calls).toBe(1);
    expect(runLog.records.map((record) => record.event)).toEqual([
      "started",
      "succeeded",
    ]);
    expect(JSON.stringify(runLog.records)).not.toContain(config.apiKey);
    expect(JSON.stringify(runLog.records)).not.toContain(
      canonicalSources[0].content,
    );

    const snapshot = reconcileDeal(canonicalDeal, canonicalSources, [
      first.extraction,
      ...canonicalExtractions.slice(1),
    ]);
    expect(snapshot).toMatchObject({
      status: "review_required",
      calculation: {
        calculatedTotalCents: 3_249_000,
        statedTotalCents: 3_471_000,
        unexplainedCents: 222_000,
      },
      coverage: { score: 82 },
      unresolvedConditionCount: 3,
    });

    const reusedForNewSourceId = await provider.extractWithMetadata({
      source: {
        ...canonicalSources[0],
        id: "source-demo-ad-copy",
      },
      bytes: imageBytes,
      trailSourceCount: 3,
    });
    expect(reusedForNewSourceId.cacheHit).toBe(true);
    expect(reusedForNewSourceId.extraction.sourceId).toBe(
      "source-demo-ad-copy",
    );
    expect(reusedForNewSourceId.extraction.claims[0].sourceId).toBe(
      "source-demo-ad-copy",
    );
    expect(transport.calls).toBe(1);
  });

  it("coalesces simultaneous unchanged extraction into one paid transport call", async () => {
    const responseGate = deferred();
    const transportStarted = deferred();
    const transport = new FakeTransport(
      completedResponse(sourceNeutralPayload(canonicalExtractions[0])),
      async () => {
        transportStarted.resolve();
        await responseGate.promise;
      },
    );
    const runLog = new MemoryLiveRunLog();
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 2 },
      transport,
      new MemoryLiveExtractionCache(),
      runLog,
    );

    const firstPromise = provider.extractWithMetadata({
      source: canonicalSources[0],
      bytes: imageBytes,
    });
    await transportStarted.promise;
    const secondPromise = provider.extractWithMetadata({
      source: canonicalSources[0],
      bytes: imageBytes,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(transport.calls).toBe(1);
    responseGate.resolve();
    const [first, second] = await Promise.all([firstPromise, secondPromise]);

    expect(first).toMatchObject({ cacheHit: false, liveCallMade: true });
    expect(second).toMatchObject({ cacheHit: true, liveCallMade: false });
    expect(provider.getBudgetStatus().callsMade).toBe(1);
    expect(runLog.records.map((record) => record.event)).toEqual([
      "started",
      "succeeded",
    ]);
  });

  it("rejects an over-cap uncached batch before transport or logging", async () => {
    const transport = new FakeTransport(completedResponse(emptyPayload));
    const runLog = new MemoryLiveRunLog();
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 1 },
      transport,
      new MemoryLiveExtractionCache(),
      runLog,
    );

    await expectCode(
      provider.extractBatchWithMetadata([
        { source: syntheticTextSource("source-batch-call-one") },
        { source: syntheticTextSource("source-batch-call-two") },
      ]),
      "call_limit",
    );

    expect(transport.calls).toBe(0);
    expect(runLog.records).toEqual([]);
    expect(provider.getBudgetStatus().callsMade).toBe(0);
  });

  it("rejects a batch whose summed reservation exceeds the spend cap", async () => {
    const first = syntheticTextSource("source-batch-spend-one");
    const second = syntheticTextSource("source-batch-spend-two");
    const firstReservation = estimateMaximumLiveCallReservation(
      await prepareLiveSource({ source: first }),
      config,
    ).maximumCostUsd;
    const secondReservation = estimateMaximumLiveCallReservation(
      await prepareLiveSource({ source: second }),
      config,
    ).maximumCostUsd;
    const maxUsd = Math.max(firstReservation, secondReservation) + 0.000_001;
    expect(firstReservation + secondReservation).toBeGreaterThan(maxUsd);
    const transport = new FakeTransport(completedResponse(emptyPayload));
    const runLog = new MemoryLiveRunLog();
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 2, maxUsd },
      transport,
      new MemoryLiveExtractionCache(),
      runLog,
    );

    await expectCode(
      provider.extractBatchWithMetadata([
        { source: first },
        { source: second },
      ]),
      "spend_limit",
    );

    expect(transport.calls).toBe(0);
    expect(runLog.records).toEqual([]);
    expect(provider.getBudgetStatus().callsMade).toBe(0);
  });

  it("charges only one new call for cached, duplicate, and unique inputs", async () => {
    const transport = new FakeTransport(completedResponse(emptyPayload));
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 2 },
      transport,
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );
    const cachedSource = syntheticTextSource("source-batch-cached");
    await provider.extractWithMetadata({ source: cachedSource });
    const cachedCopy = {
      ...cachedSource,
      id: "source-batch-cached-copy",
    };

    const outcomes = await provider.extractBatchWithMetadata([
      { source: cachedSource },
      { source: cachedCopy },
      { source: syntheticTextSource("source-batch-unique") },
    ]);

    expect(outcomes.map((outcome) => outcome.cacheHit)).toEqual([
      true,
      true,
      false,
    ]);
    expect(outcomes.map((outcome) => outcome.extraction.sourceId)).toEqual([
      cachedSource.id,
      cachedCopy.id,
      "source-batch-unique",
    ]);
    expect(transport.calls).toBe(2);
    expect(provider.getBudgetStatus().callsMade).toBe(2);
  });

  it("deduplicates identical identities inside one batch and remaps source ids", async () => {
    const transport = new FakeTransport(completedResponse(emptyPayload));
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 2 },
      transport,
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );
    const original = syntheticTextSource(
      "source-batch-duplicate-owner",
      "SYNTHETIC duplicate source content",
    );
    const duplicate = { ...original, id: "source-batch-duplicate-copy" };

    const outcomes = await provider.extractBatchWithMetadata([
      { source: original },
      { source: duplicate },
    ]);

    expect(outcomes).toHaveLength(2);
    expect(outcomes[0]).toMatchObject({ cacheHit: false, liveCallMade: true });
    expect(outcomes[1]).toMatchObject({ cacheHit: true, liveCallMade: false });
    expect(outcomes.map((outcome) => outcome.extraction.sourceId)).toEqual([
      original.id,
      duplicate.id,
    ]);
    expect(transport.calls).toBe(1);
    expect(provider.getBudgetStatus().callsMade).toBe(1);
  });

  it("atomically admits only one of two concurrent two-source batches", async () => {
    const responseGate = deferred();
    const transportStarted = deferred();
    const transport = new FakeTransport(
      completedResponse(emptyPayload),
      async () => {
        transportStarted.resolve();
        await responseGate.promise;
      },
    );
    const runLog = new MemoryLiveRunLog();
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 2 },
      transport,
      new MemoryLiveExtractionCache(),
      runLog,
    );
    const firstBatch = provider.extractBatchWithMetadata([
      { source: syntheticTextSource("source-concurrent-a") },
      { source: syntheticTextSource("source-concurrent-b") },
    ]);
    await transportStarted.promise;
    const secondBatch = provider.extractBatchWithMetadata([
      { source: syntheticTextSource("source-concurrent-c") },
      { source: syntheticTextSource("source-concurrent-d") },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(transport.calls).toBe(1);
    responseGate.resolve();
    const [firstResult, secondResult] = await Promise.allSettled([
      firstBatch,
      secondBatch,
    ]);

    expect(firstResult.status).toBe("fulfilled");
    expect(secondResult).toMatchObject({
      status: "rejected",
      reason: { code: "call_limit" },
    });
    expect(transport.calls).toBe(2);
    expect(runLog.records.map((record) => record.event)).toEqual([
      "started",
      "succeeded",
      "started",
      "succeeded",
    ]);
  });

  it("cancels every unstarted reservation after the first source fails", async () => {
    const transport = new FakeTransport({
      ...completedResponse(emptyPayload),
      errorCode: "synthetic_provider_error",
    });
    const runLog = new MemoryLiveRunLog();
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 2 },
      transport,
      new MemoryLiveExtractionCache(),
      runLog,
    );

    await expectCode(
      provider.extractBatchWithMetadata([
        { source: syntheticTextSource("source-failing-batch-one") },
        { source: syntheticTextSource("source-failing-batch-two") },
      ]),
      "provider_failed",
    );

    expect(transport.calls).toBe(1);
    expect(runLog.records.map((record) => record.event)).toEqual([
      "started",
      "failed",
    ]);
    expect(provider.getBudgetStatus().callsMade).toBe(1);
  });

  it("shares a simultaneous failed identity without a replacement call", async () => {
    const responseGate = deferred();
    const transportStarted = deferred();
    const transport = new FakeTransport(
      {
        ...completedResponse(emptyPayload),
        errorCode: "synthetic_provider_error",
      },
      async () => {
        transportStarted.resolve();
        await responseGate.promise;
      },
    );
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 2 },
      transport,
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );
    const source = syntheticTextSource("source-shared-failure");
    const first = provider.extractWithMetadata({ source });
    await transportStarted.promise;
    const second = provider.extractWithMetadata({ source });
    responseGate.resolve();
    const results = await Promise.allSettled([first, second]);

    expect(results).toEqual([
      expect.objectContaining({
        status: "rejected",
        reason: expect.objectContaining({ code: "provider_failed" }),
      }),
      expect.objectContaining({
        status: "rejected",
        reason: expect.objectContaining({ code: "provider_failed" }),
      }),
    ]);
    expect(transport.calls).toBe(1);
    expect(provider.getBudgetStatus().callsMade).toBe(1);
  });

  it("accounts for settled spend when admitting a queued call", async () => {
    const responseGate = deferred();
    const transportStarted = deferred();
    const transport = new FakeTransport(
      completedResponse(sourceNeutralPayload(canonicalExtractions[0])),
      async () => {
        transportStarted.resolve();
        await responseGate.promise;
      },
    );
    const firstPrepared = await prepareLiveSource({
      source: canonicalSources[0],
      bytes: imageBytes,
    });
    const firstReservation = estimateMaximumLiveCallReservation(
      firstPrepared,
      config,
    ).maximumCostUsd;
    const actualCost = estimateLiveUsageCostUsd(
      completedResponse(sourceNeutralPayload(canonicalExtractions[0])).usage!,
    );
    const provider = new OpenAIExtractionProvider(
      {
        ...config,
        maxCalls: 2,
        maxUsd: firstReservation + actualCost / 2,
      },
      transport,
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );

    const firstPromise = provider.extractWithMetadata({
      source: canonicalSources[0],
      bytes: imageBytes,
    });
    await transportStarted.promise;
    const secondPromise = provider.extractWithMetadata({
      source: canonicalSources[0],
      bytes: Uint8Array.from([...imageBytes, 1]),
    });

    expect(transport.calls).toBe(1);
    responseGate.resolve();
    await firstPromise;
    await expectCode(secondPromise, "spend_limit");
    expect(provider.getBudgetStatus().callsMade).toBe(1);
  });

  it("constructs a no-storage strict Responses request", async () => {
    const transport = new FakeTransport(
      completedResponse(sourceNeutralPayload(canonicalExtractions[0])),
    );
    const provider = new OpenAIExtractionProvider(
      config,
      transport,
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );

    await provider.extractWithMetadata({
      source: canonicalSources[0],
      bytes: imageBytes,
    });

    expect(transport.requests[0]).toMatchObject({
      model: "gpt-5.6",
      store: false,
      stream: false,
      max_output_tokens: 2_500,
      truncation: "disabled",
      text: {
        format: {
          type: "json_schema",
          strict: true,
        },
      },
    });
    expect(JSON.stringify(transport.requests[0])).toContain("input_image");
  });

  it("fails closed on refusals and counts the attempted call", async () => {
    const transport = new FakeTransport({
      ...completedResponse(sourceNeutralPayload(canonicalExtractions[0])),
      refusal: "Synthetic refusal",
    });
    const runLog = new MemoryLiveRunLog();
    const provider = new OpenAIExtractionProvider(
      config,
      transport,
      new MemoryLiveExtractionCache(),
      runLog,
    );

    await expectCode(
      provider.extractWithMetadata({
        source: canonicalSources[0],
        bytes: imageBytes,
      }),
      "provider_refused",
    );
    expect(runLog.records.at(-1)).toMatchObject({
      event: "failed",
      errorCode: "provider_refused",
    });
    await expectCode(
      provider.extractWithMetadata({
        source: canonicalSources[0],
        bytes: imageBytes,
      }),
      "provider_refused",
    );
    expect(transport.calls).toBe(1);
  });

  it("rejects incomplete, malformed, and unresolvable output", async () => {
    const source: SourceDocument = {
      id: "source-live-text",
      name: "synthetic-note.txt",
      kind: "text",
      mimeType: "text/plain",
      locatorLabel: "Pasted text",
      content: "Synthetic price: $12,345",
      synthetic: true,
    };
    const validPayload = liveModelExtractionSchema.parse({
      claims: [
        {
          field: "selling_price",
          label: "Selling price",
          value: "$12,345",
          amountCents: 1_234_500,
          polarity: "charge",
          arithmeticRole: "component_charge",
          locator: { label: "Pasted text", page: null },
          excerpt: "Synthetic price: $12,345",
          confidence: 0.99,
          condition: null,
          unresolved: false,
        },
      ],
      clarificationPoints: [],
    });

    const incomplete = new OpenAIExtractionProvider(
      config,
      new FakeTransport({
        ...completedResponse(validPayload),
        status: "incomplete",
        incompleteReason: "max_output_tokens",
      }),
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );
    await expectCode(
      incomplete.extractWithMetadata({ source }),
      "provider_incomplete",
    );

    const malformed = new OpenAIExtractionProvider(
      config,
      new FakeTransport({
        ...completedResponse(validPayload),
        outputText: "{",
      }),
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );
    await expectCode(
      malformed.extractWithMetadata({ source }),
      "invalid_structured_output",
    );

    const wrongExcerpt = structuredClone(validPayload);
    wrongExcerpt.claims[0].excerpt = "Price not present in the text";
    const unresolved = new OpenAIExtractionProvider(
      config,
      new FakeTransport(completedResponse(wrongExcerpt)),
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );
    await expectCode(
      unresolved.extractWithMetadata({ source }),
      "invalid_evidence_references",
    );

    const inconsistentAmount = structuredClone(validPayload);
    inconsistentAmount.claims[0].amountCents = 1;
    const inconsistent = new OpenAIExtractionProvider(
      config,
      new FakeTransport(completedResponse(inconsistentAmount)),
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );
    await expect(
      inconsistent.extractWithMetadata({ source }),
    ).rejects.toMatchObject({
      code: "invalid_evidence_references",
      message: expect.stringContaining("claims.0.amountCents"),
    });
  });

  it("enforces an explicit spend cap before transport", async () => {
    const transport = new FakeTransport(
      completedResponse(sourceNeutralPayload(canonicalExtractions[0])),
    );
    const provider = new OpenAIExtractionProvider(
      { ...config, maxUsd: 0.01 },
      transport,
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );

    await expectCode(
      provider.extractWithMetadata({
        source: canonicalSources[0],
        bytes: imageBytes,
      }),
      "spend_limit",
    );
    expect(transport.calls).toBe(0);
  });

  it("does not replace a corrupt cache entry with a second paid call", async () => {
    const transport = new FakeTransport(
      completedResponse(sourceNeutralPayload(canonicalExtractions[0])),
    );
    const corruptCache: LiveExtractionCache = {
      async get() {
        return {
          payload: { claims: "corrupt" } as never,
          returnedModel: "gpt-5.6-sol",
          responseId: "resp_previous",
        };
      },
      async set() {},
    };
    const provider = new OpenAIExtractionProvider(
      config,
      transport,
      corruptCache,
      new MemoryLiveRunLog(),
    );

    await expectCode(
      provider.extractWithMetadata({
        source: canonicalSources[0],
        bytes: imageBytes,
      }),
      "cache_invalid",
    );
    expect(transport.calls).toBe(0);
  });

  it("never accepts a cached result whose success record was not written", async () => {
    class FailingSuccessRunLog implements LiveRunLog {
      readonly records: LiveRunRecord[] = [];
      private writes = 0;

      async append(record: LiveRunRecord) {
        this.writes += 1;
        if (this.writes === 2) {
          throw new Error("synthetic log failure");
        }
        this.records.push(structuredClone(record));
      }
    }

    const transport = new FakeTransport(
      completedResponse(sourceNeutralPayload(canonicalExtractions[0])),
    );
    const runLog = new FailingSuccessRunLog();
    const provider = new OpenAIExtractionProvider(
      config,
      transport,
      new MemoryLiveExtractionCache(),
      runLog,
    );

    await expect(
      provider.extractWithMetadata({
        source: canonicalSources[0],
        bytes: imageBytes,
      }),
    ).rejects.toMatchObject({
      code: "run_log_failed",
      message: expect.stringContaining("will not retry automatically"),
    });
    await expectCode(
      provider.extractWithMetadata({
        source: canonicalSources[0],
        bytes: imageBytes,
      }),
      "cache_invalid",
    );

    expect(transport.calls).toBe(1);
    expect(runLog.records.map((record) => record.event)).toEqual([
      "started",
      "failed",
    ]);
  });
});
