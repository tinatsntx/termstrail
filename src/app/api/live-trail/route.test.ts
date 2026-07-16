import { afterEach, describe, expect, it, vi } from "vitest";

import { sourceExtractionSchema } from "../../../domain/schema";
import { LiveExtractionError } from "../../../live/errors";
import type { ExtractionRequest } from "../../../providers/extraction-provider";
import type { LiveExtractionOutcome } from "../../../live/types";
import { createLiveTrailPostHandler, POST } from "./route";

const originalLiveFlag = process.env.TERMS_TRAIL_LIVE_AI;
const testConfig = {
  apiKey: "local-test-key-never-sent",
  model: "gpt-5.6",
  maxCalls: 4,
  maxOutputTokens: 2_500,
  runLogPath: ".termstrail/test-live-trail-runs.jsonl",
};

function outcomeFor(request: ExtractionRequest): LiveExtractionOutcome {
  return {
    extraction: sourceExtractionSchema.parse({
      sourceId: request.source.id,
      providerMode: "live",
      model: "gpt-5.6-sol",
      promptVersion: "live-extraction-v3-monetary-contract",
      schemaVersion: "live-source-extraction-v3-monetary-contract",
      claims: [],
      clarificationPoints: [],
    }),
    sourceHash: request.source.id.padEnd(64, "a").slice(0, 64),
    cacheKey: request.source.id.padEnd(64, "b").slice(0, 64),
    cacheHit: false,
    liveCallMade: true,
    responseId: `resp_${request.source.id}`,
    estimatedCostUsd: 0.01,
  };
}

function manifest(sources: unknown[]) {
  return {
    version: "1",
    trailId: "synthetic-route-test",
    synthetic: true,
    syntheticAuthorization: "I_CONFIRM_SYNTHETIC_ONLY",
    purpose: "synthetic route composition test",
    metadata: {
      dealer: "Fictional Route Dealer",
      buyer: "Sample Buyer",
      vehicle: "2026 Synthetic Test Vehicle",
      reference: "SYNTHETIC-ROUTE-001",
    },
    sources,
  };
}

function requestFor(value: unknown, files: Array<[string, File]> = []) {
  const form = new FormData();
  form.set("manifest", JSON.stringify(value));
  for (const [field, file] of files) form.set(field, file);
  return new Request("http://localhost/api/live-trail", {
    method: "POST",
    body: form,
  });
}

function textSource(id: string, kind: "text" | "response" = "text") {
  return {
    id,
    kind,
    name: `${id}.txt`,
    locatorLabel: kind === "response" ? "Later response" : "Pasted text",
    content: `SYNTHETIC content for ${id}`,
  };
}

afterEach(() => {
  if (originalLiveFlag === undefined) {
    delete process.env.TERMS_TRAIL_LIVE_AI;
  } else {
    process.env.TERMS_TRAIL_LIVE_AI = originalLiveFlag;
  }
});

describe("guarded synthetic trail route", () => {
  it("rejects before parsing while live AI is disabled", async () => {
    process.env.TERMS_TRAIL_LIVE_AI = "0";
    const response = await POST(
      new Request("http://localhost/api/live-trail", {
        method: "POST",
        body: "must not be parsed",
      }),
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: { code: "live_disabled" },
    });
  });

  it("derives the source count and projects a later response", async () => {
    const requests: ExtractionRequest[] = [];
    const handler = createLiveTrailPostHandler({
      loadConfig: () => testConfig,
      getProvider: () => ({
        async extractBatchWithMetadata(batch) {
          requests.push(...batch);
          return batch.map(outcomeFor);
        },
        getBudgetStatus: () => ({
          callsMade: 2,
          maxCalls: 4,
          estimatedSpentUsd: 0.02,
          maxUsd: undefined,
        }),
      }),
    });

    const response = await handler(
      requestFor(
        manifest([
          textSource("source-route-initial"),
          textSource("source-route-response", "response"),
        ]),
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      trailId: "synthetic-route-test",
      snapshot: { id: "snapshot-synthetic-route-test-revised" },
      revision: {
        previousSnapshotId: "snapshot-synthetic-route-test-before-response",
        currentSnapshotId: "snapshot-synthetic-route-test-revised",
        addedSourceIds: ["source-route-response"],
      },
      sourceRuns: [
        { sourceId: "source-route-initial", liveCallMade: true },
        { sourceId: "source-route-response", liveCallMade: true },
      ],
    });
    expect(requests).toHaveLength(2);
    expect(requests.every((request) => request.trailSourceCount === 2)).toBe(
      true,
    );
  });

  it("rejects five actual source declarations without calling a provider", async () => {
    const extractBatchWithMetadata = vi.fn();
    const handler = createLiveTrailPostHandler({
      loadConfig: () => testConfig,
      getProvider: () => ({
        extractBatchWithMetadata,
        getBudgetStatus: () => ({
          callsMade: 0,
          maxCalls: 4,
          estimatedSpentUsd: 0,
          maxUsd: undefined,
        }),
      }),
    });
    const sources = Array.from({ length: 5 }, (_, index) =>
      textSource(`source-route-${index + 1}`),
    );

    const response = await handler(requestFor(manifest(sources)));

    expect(response.status).toBe(422);
    expect(extractBatchWithMetadata).not.toHaveBeenCalled();
  });

  it("surfaces whole-batch call admission rejection from the provider", async () => {
    const extractBatchWithMetadata = vi.fn(async () => {
      throw new LiveExtractionError(
        "call_limit",
        "The whole batch cannot be admitted.",
      );
    });
    const handler = createLiveTrailPostHandler({
      loadConfig: () => ({ ...testConfig, maxCalls: 1 }),
      getProvider: () => ({
        extractBatchWithMetadata,
        getBudgetStatus: () => ({
          callsMade: 0,
          maxCalls: 1,
          estimatedSpentUsd: 0,
          maxUsd: undefined,
        }),
      }),
    });

    const response = await handler(
      requestFor(
        manifest([
          textSource("source-route-call-one"),
          textSource("source-route-call-two"),
        ]),
      ),
    );

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: { code: "call_limit" },
    });
    expect(extractBatchWithMetadata).toHaveBeenCalledTimes(1);
  });

  it("surfaces whole-batch spend admission rejection from the provider", async () => {
    const extractBatchWithMetadata = vi.fn(async () => {
      throw new LiveExtractionError(
        "spend_limit",
        "The whole batch cannot be admitted.",
      );
    });
    const handler = createLiveTrailPostHandler({
      loadConfig: () => ({ ...testConfig, maxUsd: 0.000_001 }),
      getProvider: () => ({
        extractBatchWithMetadata,
        getBudgetStatus: () => ({
          callsMade: 0,
          maxCalls: 4,
          estimatedSpentUsd: 0,
          maxUsd: 0.000_001,
        }),
      }),
    });

    const response = await handler(
      requestFor(
        manifest([
          textSource("source-route-spend-one"),
          textSource("source-route-spend-two"),
        ]),
      ),
    );

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: { code: "spend_limit" },
    });
    expect(extractBatchWithMetadata).toHaveBeenCalledTimes(1);
  });

  it("allows an exhausted budget to serve an entirely cached batch", async () => {
    const extractBatchWithMetadata = vi.fn(async (batch: ExtractionRequest[]) =>
      batch.map((request) => ({
        ...outcomeFor(request),
        cacheHit: true,
        liveCallMade: false,
      })),
    );
    const handler = createLiveTrailPostHandler({
      loadConfig: () => ({ ...testConfig, maxCalls: 4, maxUsd: 0.1 }),
      getProvider: () => ({
        extractBatchWithMetadata,
        getBudgetStatus: () => ({
          callsMade: 4,
          maxCalls: 4,
          estimatedSpentUsd: 0.1,
          maxUsd: 0.1,
        }),
      }),
    });

    const response = await handler(
      requestFor(
        manifest([
          textSource("source-route-cached-one"),
          textSource("source-route-cached-two"),
        ]),
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.sourceRuns).toEqual([
      expect.objectContaining({
        sourceId: "source-route-cached-one",
        cacheHit: true,
        liveCallMade: false,
      }),
      expect.objectContaining({
        sourceId: "source-route-cached-two",
        cacheHit: true,
        liveCallMade: false,
      }),
    ]);
    expect(extractBatchWithMetadata).toHaveBeenCalledTimes(1);
  });

  it("rejects duplicate source ids without calling a provider", async () => {
    const extractBatchWithMetadata = vi.fn();
    const handler = createLiveTrailPostHandler({
      loadConfig: () => testConfig,
      getProvider: () => ({
        extractBatchWithMetadata,
        getBudgetStatus: () => ({
          callsMade: 0,
          maxCalls: 4,
          estimatedSpentUsd: 0,
          maxUsd: undefined,
        }),
      }),
    });

    const response = await handler(
      requestFor(
        manifest([
          textSource("source-route-duplicate"),
          textSource("source-route-duplicate"),
        ]),
      ),
    );

    expect(response.status).toBe(422);
    expect(extractBatchWithMetadata).not.toHaveBeenCalled();
  });

  it("preflights every file before allowing the first provider call", async () => {
    const extractBatchWithMetadata = vi.fn();
    const handler = createLiveTrailPostHandler({
      loadConfig: () => testConfig,
      getProvider: () => ({
        extractBatchWithMetadata,
        getBudgetStatus: () => ({
          callsMade: 0,
          maxCalls: 4,
          estimatedSpentUsd: 0,
          maxUsd: undefined,
        }),
      }),
    });
    const badImage = new File(
      [Uint8Array.from([0x00, 0x01, 0x02])],
      "synthetic-bad.png",
      { type: "image/png" },
    );
    const value = manifest([
      textSource("source-route-valid-text"),
      {
        id: "source-route-bad-image",
        kind: "image",
        name: "synthetic-bad.png",
        locatorLabel: "Image",
        fileField: "file-bad-image",
      },
    ]);

    const response = await handler(
      requestFor(value, [["file-bad-image", badImage]]),
    );

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: { code: "unsupported_source" },
    });
    expect(extractBatchWithMetadata).not.toHaveBeenCalled();
  });

  it("rejects a manifest that does not affirm synthetic-only material", async () => {
    const handler = createLiveTrailPostHandler({
      loadConfig: () => testConfig,
      getProvider: () => {
        throw new Error("provider must not be constructed");
      },
    });
    const value = {
      ...manifest([textSource("source-route-real")]),
      synthetic: false,
    };

    const response = await handler(requestFor(value));

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({ ok: false });
  });
});
