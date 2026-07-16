import { randomUUID } from "node:crypto";

import { z } from "zod";

import type { SourceExtraction } from "../domain/schema";
import type {
  ExtractionProvider,
  ExtractionRequest,
} from "./extraction-provider";
import type { LiveExtractionCache } from "../live/cache";
import { LiveExtractionError } from "../live/errors";
import { validateLiveEvidenceReferences } from "../live/evidence";
import {
  LIVE_PROMPT_VERSION,
  LIVE_SCHEMA_VERSION,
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
const REQUEST_FRAMING_TOKEN_BUFFER = 512;

export function estimateLiveUsageCostUsd(usage: LiveTokenUsage) {
  const cachedInput = Math.min(
    usage.inputTokens,
    Math.max(0, usage.cachedInputTokens),
  );
  const uncachedInput = Math.max(0, usage.inputTokens - cachedInput);
  const cacheWriteInput = Math.min(
    uncachedInput,
    Math.max(0, usage.cacheWriteTokens),
  );
  const ordinaryInput = uncachedInput - cacheWriteInput;
  const cost =
    (ordinaryInput * SOL_INPUT_USD_PER_MILLION +
      cacheWriteInput * SOL_CACHE_WRITE_USD_PER_MILLION +
      cachedInput * SOL_CACHED_INPUT_USD_PER_MILLION +
      usage.outputTokens * SOL_OUTPUT_USD_PER_MILLION) /
    1_000_000;
  return Number(cost.toFixed(8));
}

export function estimateMaximumLiveCallReservation(
  source: PreparedLiveSource,
  config: LiveAiConfig,
) {
  const requestUtf8Bytes = Buffer.byteLength(
    JSON.stringify(buildResponsesRequest(source, config)),
    "utf8",
  );
  // A token cannot represent less than one UTF-8 byte. Pricing every request
  // byte as a cache-write token, then adding a framing buffer, intentionally
  // over-reserves the visible request instead of trusting the short source-only
  // estimate. This remains a local estimate, not a provider billing ceiling.
  const conservativeInputTokenUpperBound = Math.max(
    source.estimatedInputTokens,
    requestUtf8Bytes + REQUEST_FRAMING_TOKEN_BUFFER,
  );
  const cost =
    (conservativeInputTokenUpperBound * SOL_CACHE_WRITE_USD_PER_MILLION +
      config.maxOutputTokens * SOL_OUTPUT_USD_PER_MILLION) /
    1_000_000;
  return {
    requestUtf8Bytes,
    framingTokenBuffer: REQUEST_FRAMING_TOKEN_BUFFER,
    conservativeInputTokenUpperBound,
    maximumCostUsd: Number(cost.toFixed(8)),
  };
}

class LiveBudgetGuard {
  private callsMade = 0;
  private estimatedSpentUsd = 0;
  private reservedUsd = 0;

  constructor(private readonly config: LiveAiConfig) {}

  reserve(maximumCallCostUsd: number) {
    return this.reserveBatch([maximumCallCostUsd])[0];
  }

  reserveBatch(maximumCallCostsUsd: number[]) {
    if (this.callsMade + maximumCallCostsUsd.length > this.config.maxCalls) {
      throw new LiveExtractionError(
        "call_limit",
        "The configured live call cap cannot admit this whole batch.",
      );
    }
    const batchReservationUsd = maximumCallCostsUsd.reduce(
      (total, cost) => total + cost,
      0,
    );
    if (
      this.config.maxUsd !== undefined &&
      this.estimatedSpentUsd + this.reservedUsd + batchReservationUsd >
        this.config.maxUsd
    ) {
      throw new LiveExtractionError(
        "spend_limit",
        "The configured live spend cap cannot admit this whole batch.",
      );
    }
    this.callsMade += maximumCallCostsUsd.length;
    this.reservedUsd += batchReservationUsd;
    return [...maximumCallCostsUsd];
  }

  cancel(reservationUsd: number) {
    this.callsMade = Math.max(0, this.callsMade - 1);
    this.reservedUsd = Math.max(0, this.reservedUsd - reservationUsd);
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
  private readonly rejectedCacheKeys = new Set<string>();
  private readonly failedLiveCacheKeys = new Map<
    string,
    { code: LiveExtractionError["code"]; message: string }
  >();
  private batchTail: Promise<void> = Promise.resolve();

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
    return (await this.extractBatchWithMetadata([request]))[0];
  }

  async extractBatchWithMetadata(
    requests: ExtractionRequest[],
  ): Promise<LiveExtractionOutcome[]> {
    if (requests.length === 0) return [];

    // Validate and prepare the entire bundle before it can enter the paid
    // admission queue. This prevents a malformed later source from following
    // an earlier transport call.
    const preparedRequests = await Promise.all(
      requests.map(async (request, index) => {
        const source = await prepareLiveSource(request);
        const purpose = normalizeLivePurpose(request.purpose);
        const cacheKey = createExtractionCacheKey({
          sourceHash: source.sourceHash,
          sourceName: source.source.name,
          sourceKind: source.source.kind,
          sourceMimeType: source.source.mimeType,
          locatorLabel: source.source.locatorLabel,
          model: this.config.model,
          maxOutputTokens: this.config.maxOutputTokens,
          promptVersion: LIVE_PROMPT_VERSION,
          schemaVersion: LIVE_SCHEMA_VERSION,
        });
        return { index, source, purpose, cacheKey };
      }),
    );

    return this.withBatchLock(async () => {
      const groups = new Map<
        string,
        Array<(typeof preparedRequests)[number]>
      >();
      for (const prepared of preparedRequests) {
        groups.set(prepared.cacheKey, [
          ...(groups.get(prepared.cacheKey) ?? []),
          prepared,
        ]);
      }
      const owners = [...groups.values()].map((group) => group[0]);
      const outcomesByKey = new Map<string, LiveExtractionOutcome>();
      const liveOwners: typeof owners = [];

      // Classify every unique request before reserving anything. Cache-only
      // bundles therefore remain available after the paid budget is exhausted.
      for (const owner of owners) {
        const cached = await this.readCache(owner.cacheKey);
        if (cached) {
          outcomesByKey.set(
            owner.cacheKey,
            this.cachedOutcome(cached, owner.source, owner.cacheKey),
          );
          continue;
        }
        const priorFailure = this.failedLiveCacheKeys.get(owner.cacheKey);
        if (priorFailure) {
          throw new LiveExtractionError(
            priorFailure.code,
            `${priorFailure.message} TermsTrail will not start a replacement paid call automatically.`,
          );
        }
        liveOwners.push(owner);
      }

      const reservations = this.budget.reserveBatch(
        liveOwners.map(
          ({ source }) =>
            estimateMaximumLiveCallReservation(source, this.config)
              .maximumCostUsd,
        ),
      );

      for (const [liveIndex, owner] of liveOwners.entries()) {
        try {
          outcomesByKey.set(
            owner.cacheKey,
            await this.performLiveExtraction(
              owner.source,
              owner.purpose,
              owner.cacheKey,
              reservations[liveIndex],
            ),
          );
        } catch (error) {
          const failure =
            error instanceof LiveExtractionError
              ? error
              : new LiveExtractionError(
                  "provider_failed",
                  "The live extraction provider failed. No analysis was accepted.",
                );
          this.failedLiveCacheKeys.set(owner.cacheKey, {
            code: failure.code,
            message: failure.message,
          });
          for (const reservation of reservations.slice(liveIndex + 1)) {
            this.budget.cancel(reservation);
          }
          throw failure;
        }
      }

      const results: LiveExtractionOutcome[] = [];
      for (const prepared of preparedRequests) {
        const owner = groups.get(prepared.cacheKey)?.[0];
        const ownerOutcome = outcomesByKey.get(prepared.cacheKey);
        if (!owner || !ownerOutcome) {
          throw new LiveExtractionError(
            "cache_invalid",
            "The admitted batch completed without a reusable extraction result.",
          );
        }
        if (prepared.index === owner.index) {
          results.push(ownerOutcome);
          continue;
        }
        const cached = await this.readCache(prepared.cacheKey);
        if (!cached) {
          throw new LiveExtractionError(
            "cache_invalid",
            "A duplicate batch source completed without a reusable cache entry. TermsTrail will not start a replacement paid call automatically.",
          );
        }
        results.push(
          this.cachedOutcome(cached, prepared.source, prepared.cacheKey),
        );
      }
      return results;
    });
  }

  private async withBatchLock<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.batchTail;
    let release!: () => void;
    this.batchTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release();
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
    reservation: number,
  ): Promise<LiveExtractionOutcome> {
    const runBase = {
      recordVersion: "1" as const,
      runId: randomUUID(),
      timestamp: new Date().toISOString(),
      purpose,
      sourceHash: source.sourceHash,
      cacheKey,
      requestedModel: this.config.model,
      promptVersion: LIVE_PROMPT_VERSION,
      schemaVersion: LIVE_SCHEMA_VERSION,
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
    } catch (error) {
      const issuePaths =
        error instanceof z.ZodError
          ? [
              ...new Set(
                error.issues.map((issue) => issue.path.join(".") || "root"),
              ),
            ].slice(0, 6)
          : [];
      throw new LiveExtractionError(
        failureCode,
        issuePaths.length > 0
          ? `The structured extraction failed canonical schema validation at: ${issuePaths.join(", ")}.`
          : "The structured extraction failed canonical schema validation.",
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
