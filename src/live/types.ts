import type { SourceExtraction } from "../domain/schema";
import type { LiveModelExtraction } from "./model-schema";

export interface LiveTokenUsage {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
}

export interface LiveTransportResponse {
  responseId: string;
  returnedModel: string;
  status: string | undefined;
  errorCode?: string;
  incompleteReason?: string;
  refusal?: string;
  outputText: string;
  usage?: LiveTokenUsage;
}

export interface LiveCacheEntry {
  payload: LiveModelExtraction;
  returnedModel: string;
  responseId: string;
  usage?: LiveTokenUsage;
}

export interface LiveExtractionOutcome {
  extraction: SourceExtraction;
  sourceHash: string;
  cacheKey: string;
  cacheHit: boolean;
  liveCallMade: boolean;
  responseId: string;
  usage?: LiveTokenUsage;
  estimatedCostUsd?: number;
}
