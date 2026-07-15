import { afterEach, describe, expect, it } from "vitest";

import { sourceExtractionSchema } from "../../../domain/schema";
import type { ExtractionRequest } from "../../../providers/extraction-provider";
import { LiveExtractionError } from "../../../live/errors";
import type { LiveExtractionOutcome } from "../../../live/types";
import { createLiveExtractionPostHandler, POST } from "./route";

const originalLiveFlag = process.env.TERMS_TRAIL_LIVE_AI;

const testConfig = {
  apiKey: "local-test-key-never-sent",
  model: "gpt-5.6",
  maxCalls: 1,
  maxOutputTokens: 3_000,
  runLogPath: ".termstrail/test-live-runs.jsonl",
};

function outcomeFor(request: ExtractionRequest): LiveExtractionOutcome {
  return {
    extraction: sourceExtractionSchema.parse({
      sourceId: request.source.id,
      providerMode: "live",
      model: "gpt-5.6-sol",
      promptVersion: "live-extraction-v1",
      schemaVersion: "1.0.0",
      claims: [],
      clarificationPoints: [],
    }),
    sourceHash: "a".repeat(64),
    cacheKey: "b".repeat(64),
    cacheHit: false,
    liveCallMade: true,
    responseId: "resp_synthetic_route_test",
    estimatedCostUsd: 0.01,
  };
}

function textForm() {
  const form = new FormData();
  form.set("synthetic", "true");
  form.set("id", "source-route-text");
  form.set("kind", "text");
  form.set("name", "synthetic-quote.txt");
  form.set("content", "Synthetic selling price: $12,345");
  form.set("trailSourceCount", "1");
  form.set("purpose", "offline route composition test");
  return form;
}

afterEach(() => {
  if (originalLiveFlag === undefined) {
    delete process.env.TERMS_TRAIL_LIVE_AI;
  } else {
    process.env.TERMS_TRAIL_LIVE_AI = originalLiveFlag;
  }
});

describe("guarded live extraction route", () => {
  it("rejects before parsing a request while live AI is disabled", async () => {
    process.env.TERMS_TRAIL_LIVE_AI = "0";
    const response = await POST(
      new Request("http://localhost/api/live-extract", {
        method: "POST",
        body: "this body must not be parsed",
      }),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: { code: "live_disabled" },
    });
  });

  it("composes a successful synthetic multipart request through the provider boundary", async () => {
    const requests: ExtractionRequest[] = [];
    const handler = createLiveExtractionPostHandler({
      loadConfig: () => testConfig,
      getProvider: () => ({
        async extractWithMetadata(request) {
          requests.push(request);
          return outcomeFor(request);
        },
        getBudgetStatus() {
          return {
            callsMade: 1,
            maxCalls: 1,
            estimatedSpentUsd: 0.01,
            maxUsd: undefined,
          };
        },
      }),
    });

    const response = await handler(
      new Request("http://localhost/api/live-extract", {
        method: "POST",
        body: textForm(),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      liveCallMade: true,
      cacheHit: false,
      extraction: {
        sourceId: "source-route-text",
        providerMode: "live",
      },
      budget: { callsMade: 1, maxCalls: 1 },
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      trailSourceCount: 1,
      purpose: "offline route composition test",
      source: {
        id: "source-route-text",
        kind: "text",
        content: "Synthetic selling price: $12,345",
        synthetic: true,
      },
    });
  });

  it("passes a synthetic PNG payload through the multipart route", async () => {
    const requests: ExtractionRequest[] = [];
    const handler = createLiveExtractionPostHandler({
      loadConfig: () => testConfig,
      getProvider: () => ({
        async extractWithMetadata(request) {
          requests.push(request);
          return outcomeFor(request);
        },
        getBudgetStatus: () => ({
          callsMade: 1,
          maxCalls: 1,
          estimatedSpentUsd: 0,
          maxUsd: undefined,
        }),
      }),
    });
    const form = new FormData();
    form.set("synthetic", "true");
    form.set("id", "source-route-image");
    form.set("kind", "image");
    form.set(
      "file",
      new File(
        [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
        "synthetic-quote.png",
        { type: "image/png" },
      ),
    );

    const response = await handler(
      new Request("http://localhost/api/live-extract", {
        method: "POST",
        body: form,
      }),
    );

    expect(response.status).toBe(200);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.source).toMatchObject({
      id: "source-route-image",
      name: "synthetic-quote.png",
      kind: "image",
      mimeType: "image/png",
      synthetic: true,
    });
    expect(requests[0]?.bytes).toEqual(
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  });

  it("surfaces a provider refusal without accepting partial analysis", async () => {
    const handler = createLiveExtractionPostHandler({
      loadConfig: () => testConfig,
      getProvider: () => ({
        async extractWithMetadata() {
          throw new LiveExtractionError(
            "provider_refused",
            "The provider declined this extraction. No analysis was accepted.",
          );
        },
        getBudgetStatus: () => ({
          callsMade: 1,
          maxCalls: 1,
          estimatedSpentUsd: 0,
          maxUsd: undefined,
        }),
      }),
    });

    const response = await handler(
      new Request("http://localhost/api/live-extract", {
        method: "POST",
        body: textForm(),
      }),
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: {
        code: "provider_refused",
        message:
          "The provider declined this extraction. No analysis was accepted.",
      },
    });
  });
});
