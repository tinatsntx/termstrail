import { randomUUID } from "node:crypto";

import { SCHEMA_VERSION, type SourceExtraction } from "../domain/schema";
import type {
  ExtractionProvider,
  ExtractionRequest,
} from "./extraction-provider";
import type { LiveExtractionCache } from "../live/cache";
import { LiveExtractionError } from "../live/errors";
import { validateLiveEvidenceReferences } from "../live/evidence";
import {
  LIVE_PROMPT_VERSION,
  liveModelExtractionSchema,
  materializeLiveExtraction,
} from "../live/model-schema";
import {
  buildResponsesRequest,
  type ResponsesTransport,
} from "../live/openai-transport";
import type { LiveRunLog, LiveRunRecord } from "../live/run-log";
import {
  createExtractionCacheKey,
  normalizeLivePurpose,
  prepareLiveSource,
  type PreparedLiveSource,
} from "../live/source";
import type {
  LiveExtractionOutcome,
  LiveTokenUsage,
  LiveTransportResponse,
} from "../live/types";
import type { LiveAiConfig } from "../live/config";

const SOL_INPUT_USD_PER_MILLION = 5;
const SOL_CACHED_INPUT_USD_PER_MILLION = 0.5;
const SOL_CACHE_WRITE_USD_PER_MILLION = 6.25;
const SOL_OUTPUT_USD_PER_MILLION = 30;

export function estimateLiveUsageCostUsd(usage: LiveTokenUsage) {
  const uncachedInput = Math.max(
    0,
    usage.inputTokens - usage.cachedInputTokens,
  );
  const cacheWriteInput = Math.min(
    uncachedInput,
    Math.max(0, usage.cacheWriteTokens),
  );
  const ordinaryInput = uncachedInput - cacheWriteInput;
  const cost =
    (ordinaryInput * SOL_INPUT_USD_PER_MILLION +
      cacheWriteInput * SOL_CACHE_WRITE_USD_PER_MILLION +
      usage.cachedInputTokens * SOL_CACHED_INPUT_USD_PER_MILLION +
      usage.outputTokens * SOL_OUTPUT_USD_PER_MILLION) /
    1_000_000;
  return Number(cost.toFixed(8));
}

function estimateMaximumCallCostUsd(
  source: PreparedLiveSource,
  maxOutputTokens: number,
) {
  const cost =
    (source.estimatedInputTokens * SOL_CACHE_WRITE_USD_PER_MILLION +
      maxOutputTokens * SOL_OUTPUT_USD_PER_MILLION) /
    1_000_000;
  return Number(cost.toFixed(8));
}

class LiveBudgetGuard {
  private callsMade = 0;
  private estimatedSpentUsd = 0;
  private reservedUsd = 0;

  constructor(private readonly config: LiveAiConfig) {}

  reserve(maximumCallCostUsd: number) {
    if (this.callsMade >= this.config.maxCalls) {
      throw new LiveExtractionError(
        "call_limit",
        "The configured live call cap has been reached.",
      );
    }
    if (
      this.config.maxUsd !== undefined &&
      this.estimatedSpentUsd + this.reservedUsd + maximumCallCostUsd >
        this.config.maxUsd
    ) {
      throw new LiveExtractionError(
        "spend_limit",
        "The configured live spend cap would be exceeded.",
      );
    }
    this.callsMade += 1;
    this.reservedUsd += maximumCallCostUsd;
    return maximumCallCostUsd;
  }

  settle(reservationUsd: number, estimatedCostUsd = reservationUsd) {
    this.reservedUsd = Math.max(0, this.reservedUsd - reservationUsd);
    this.estimatedSpentUsd += estimatedCostUsd;
  }

  status() {
    return {
      callsMade: this.callsMade,
      maxCalls: this.config.maxCalls,
      estimatedSpentUsd: Number(this.estimatedSpentUsd.toFixed(8)),
      maxUsd: this.config.maxUsd,
    };
  }
}

export class OpenAIExtractionProvider implements ExtractionProvider {
  readonly mode = "live" as const;
  private readonly budget: LiveBudgetGuard;
  private readonly inFlight = new Map<string, Promise<LiveExtractionOutcome>>();
  private readonly rejectedCacheKeys = new Set<string>();

  constructor(
    private readonly config: LiveAiConfig,
    private readonly transport: ResponsesTransport,
    private readonly cache: LiveExtractionCache,
    private readonly runLog: LiveRunLog,
  ) {
    this.budget = new LiveBudgetGuard(config);
  }

  getBudgetStatus() {
    return this.budget.status();
  }

  async extract(request: ExtractionRequest): Promise<SourceExtraction> {
    return (await this.extractWithMetadata(request)).extraction;
  }

  async extractWithMetadata(
    request: ExtractionRequest,
  ): Promise<LiveExtractionOutcome> {
    const source = await prepareLiveSource(request);
    const purpose = normalizeLivePurpose(request.purpose);
    const cacheKey = createExtractionCacheKey({
      sourceHash: source.sourceHash,
      model: this.config.model,
      promptVersion: LIVE_PROMPT_VERSION,
      schemaVersion: SCHEMA_VERSION,
    });

    const cached = await this.readCache(cacheKey);
    if (cached) {
      return this.cachedOutcome(cached, source, cacheKey);
    }

    const existing = this.inFlight.get(cacheKey);
    if (existing) {
      await existing;
      const completed = await this.readCache(cacheKey);
      if (!completed) {
        throw new LiveExtractionError(
          "cache_invalid",
          "The shared live extraction completed without a reusable cache entry. TermsTrail will not start a replacement paid call automatically.",
        );
      }
      return this.cachedOutcome(completed, source, cacheKey);
    }

    const operation = this.performLiveExtraction(source, purpose, cacheKey);
    this.inFlight.set(cacheKey, operation);
    try {
      return await operation;
    } finally {
      if (this.inFlight.get(cacheKey) === operation) {
        this.inFlight.delete(cacheKey);
      }
    }
  }

  private cachedOutcome(
    cached: NonNullable<Awaited<ReturnType<LiveExtractionCache["get"]>>>,
    source: PreparedLiveSource,
    cacheKey: string,
  ): LiveExtractionOutcome {
    const extraction = this.materializeAndValidate(
      cached.payload,
      cached.returnedModel,
      source,
      "cache_invalid",
    );
    return {
      extraction,
      sourceHash: source.sourceHash,
      cacheKey,
      cacheHit: true,
      liveCallMade: false,
      responseId: cached.responseId,
      usage: cached.usage,
      estimatedCostUsd: cached.usage
        ? estimateLiveUsageCostUsd(cached.usage)
        : undefined,
    };
  }

  private async performLiveExtraction(
    source: PreparedLiveSource,
    purpose: string,
    cacheKey: string,
  ): Promise<LiveExtractionOutcome> {
    const reservation = this.budget.reserve(
      estimateMaximumCallCostUsd(source, this.config.maxOutputTokens),
    );

    const runBase = {
      recordVersion: "1" as const,
      runId: randomUUID(),
      timestamp: new Date().toISOString(),
      purpose,
      sourceHash: source.sourceHash,
      cacheKey,
      requestedModel: this.config.model,
      promptVersion: LIVE_PROMPT_VERSION,
      schemaVersion: SCHEMA_VERSION,
    };

    try {
      await this.appendRunRecord({ ...runBase, event: "started" });
    } catch (error) {
      this.budget.settle(reservation, 0);
      throw error;
    }

    let response: LiveTransportResponse;
    try {
      response = await this.transport.create(
        buildResponsesRequest(source, this.config),
      );
    } catch {
      this.budget.settle(reservation);
      await this.appendRunRecord({
        ...runBase,
        timestamp: new Date().toISOString(),
        event: "failed",
        errorCode: "provider_failed",
      });
      throw new LiveExtractionError(
        "provider_failed",
        "The live extraction provider failed. No analysis was accepted.",
      );
    }

    const estimatedCostUsd = response.usage
      ? estimateLiveUsageCostUsd(response.usage)
      : undefined;
    this.budget.settle(reservation, estimatedCostUsd);

    try {
      const payload = this.parseResponse(response);
      const extraction = this.materializeAndValidate(
        payload,
        response.returnedModel,
        source,
        "invalid_evidence_references",
      );

      try {
        await this.cache.set(cacheKey, {
          payload,
          returnedModel: response.returnedModel,
          responseId: response.responseId,
          usage: response.usage,
        });
      } catch {
        throw new LiveExtractionError(
          "cache_invalid",
          "The live result could not be cached, so it was not accepted.",
        );
      }

      try {
        await this.appendRunRecord({
          ...runBase,
          timestamp: new Date().toISOString(),
          event: "succeeded",
          responseId: response.responseId,
          returnedModel: response.returnedModel,
          usage: response.usage,
          estimatedCostUsd,
        });
      } catch (error) {
        this.rejectedCacheKeys.add(cacheKey);
        throw error;
      }

      return {
        extraction,
        sourceHash: source.sourceHash,
        cacheKey,
        cacheHit: false,
        liveCallMade: true,
        responseId: response.responseId,
        usage: response.usage,
        estimatedCostUsd,
      };
    } catch (error) {
      const liveError =
        error instanceof LiveExtractionError
          ? error
          : new LiveExtractionError(
              "invalid_structured_output",
              "The provider output did not match the required schema.",
            );

      await this.appendRunRecord({
        ...runBase,
        timestamp: new Date().toISOString(),
        event: "failed",
        errorCode: liveError.code,
        responseId: response.responseId,
        returnedModel: response.returnedModel,
        usage: response.usage,
        estimatedCostUsd,
      });
      throw liveError;
    }
  }

  private async readCache(cacheKey: string) {
    if (this.rejectedCacheKeys.has(cacheKey)) {
      throw new LiveExtractionError(
        "cache_invalid",
        "A prior live result was not durably logged, so its cache entry cannot be accepted and no replacement paid call will start automatically.",
      );
    }
    try {
      const cached = await this.cache.get(cacheKey);
      if (!cached) return undefined;
      return {
        ...cached,
        payload: liveModelExtractionSchema.parse(cached.payload),
      };
    } catch {
      throw new LiveExtractionError(
        "cache_invalid",
        "The session cache is invalid. TermsTrail will not make a replacement paid call automatically.",
      );
    }
  }

  private parseResponse(response: LiveTransportResponse) {
    if (response.errorCode) {
      throw new LiveExtractionError(
        "provider_failed",
        "The live extraction provider returned an error. No analysis was accepted.",
      );
    }
    if (response.status !== "completed") {
      throw new LiveExtractionError(
        "provider_incomplete",
        "The live extraction did not complete. No partial analysis was accepted.",
      );
    }
    if (response.refusal) {
      throw new LiveExtractionError(
        "provider_refused",
        "The provider declined this extraction. No analysis was accepted.",
      );
    }
    if (!response.outputText) {
      throw new LiveExtractionError(
        "invalid_structured_output",
        "The provider returned no structured extraction.",
      );
    }

    try {
      return liveModelExtractionSchema.parse(JSON.parse(response.outputText));
    } catch {
      throw new LiveExtractionError(
        "invalid_structured_output",
        "The provider output did not match the required schema.",
      );
    }
  }

  private materializeAndValidate(
    payload: Parameters<typeof materializeLiveExtraction>[0],
    returnedModel: string,
    source: PreparedLiveSource,
    failureCode: "cache_invalid" | "invalid_evidence_references",
  ) {
    let extraction: SourceExtraction;
    try {
      extraction = materializeLiveExtraction(
        payload,
        source.source.id,
        returnedModel,
      );
    } catch {
      throw new LiveExtractionError(
        failureCode,
        "The structured extraction failed canonical schema validation.",
      );
    }

    const evidenceIssues = validateLiveEvidenceReferences(source, extraction);
    if (evidenceIssues.length > 0) {
      throw new LiveExtractionError(
        failureCode,
        "The structured extraction contained unresolved evidence references.",
      );
    }
    return extraction;
  }

  private async appendRunRecord(record: LiveRunRecord) {
    try {
      await this.runLog.append(record);
    } catch {
      throw new LiveExtractionError(
        "run_log_failed",
        "The secret-free live run log could not be written. TermsTrail accepted no analysis and will not retry automatically; reconcile the local run state before continuing.",
      );
    }
  }
}
