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
import type { LiveTransportResponse } from "../live/types";
import {
  estimateLiveUsageCostUsd,
  OpenAIExtractionProvider,
} from "./openai-provider";

const config: LiveAiConfig = {
  apiKey: "local-test-key-never-sent",
  model: "gpt-5.6",
  maxCalls: 1,
  maxOutputTokens: 3_000,
  runLogPath: ".termstrail/test-live-runs.jsonl",
};

const imageBytes = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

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
  it("accounts for cached input, cache writes, and output in the cost estimate", () => {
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

  it("counts in-flight reservations when enforcing a spend cap", async () => {
    const responseGate = deferred();
    const transportStarted = deferred();
    const transport = new FakeTransport(
      completedResponse(sourceNeutralPayload(canonicalExtractions[0])),
      async () => {
        transportStarted.resolve();
        await responseGate.promise;
      },
    );
    const provider = new OpenAIExtractionProvider(
      { ...config, maxCalls: 2, maxUsd: 0.13 },
      transport,
      new MemoryLiveExtractionCache(),
      new MemoryLiveRunLog(),
    );

    const firstPromise = provider.extractWithMetadata({
      source: canonicalSources[0],
      bytes: imageBytes,
    });
    await transportStarted.promise;
    await expectCode(
      provider.extractWithMetadata({
        source: canonicalSources[0],
        bytes: Uint8Array.from([...imageBytes, 1]),
      }),
      "spend_limit",
    );

    expect(transport.calls).toBe(1);
    responseGate.resolve();
    await firstPromise;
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
      max_output_tokens: 3_000,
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
      "call_limit",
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
