import { MemoryLiveExtractionCache } from "./cache";
import type { LiveAiConfig } from "./config";
import { OpenAIResponsesTransport } from "./openai-transport";
import { JsonlLiveRunLog } from "./run-log";
import { OpenAIExtractionProvider } from "../providers/openai-provider";

let provider: OpenAIExtractionProvider | undefined;

export function getLiveExtractionProvider(config: LiveAiConfig) {
  provider ??= new OpenAIExtractionProvider(
    config,
    new OpenAIResponsesTransport(config.apiKey),
    new MemoryLiveExtractionCache(),
    new JsonlLiveRunLog(config.runLogPath),
  );
  return provider;
}
