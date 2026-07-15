import OpenAI from "openai";
import type {
  ResponseCreateParamsNonStreaming,
  ResponseInputContent,
} from "openai/resources/responses/responses";

import type { LiveAiConfig } from "./config";
import { LIVE_MODEL_EXTRACTION_JSON_SCHEMA } from "./model-schema";
import { buildLiveSourcePrompt, LIVE_EXTRACTION_INSTRUCTIONS } from "./prompt";
import type { PreparedLiveSource } from "./source";
import type { LiveTokenUsage, LiveTransportResponse } from "./types";

export interface ResponsesTransport {
  create(
    request: ResponseCreateParamsNonStreaming,
  ): Promise<LiveTransportResponse>;
}

function toDataUrl(mimeType: string, bytes: Uint8Array) {
  return `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;
}

function buildInputContent(source: PreparedLiveSource): ResponseInputContent[] {
  const prompt: ResponseInputContent = {
    type: "input_text",
    text: buildLiveSourcePrompt(source.source),
  };

  if (source.payload.kind === "text") {
    return [
      prompt,
      {
        type: "input_text",
        text: source.payload.text,
      },
    ];
  }

  if (source.payload.kind === "pdf") {
    return [
      prompt,
      {
        type: "input_file",
        filename: source.payload.filename,
        file_data: toDataUrl(source.payload.mimeType, source.payload.bytes),
        detail: "high",
      },
    ];
  }

  return [
    prompt,
    {
      type: "input_image",
      image_url: toDataUrl(source.payload.mimeType, source.payload.bytes),
      detail: "high",
    },
  ];
}

export function buildResponsesRequest(
  source: PreparedLiveSource,
  config: LiveAiConfig,
): ResponseCreateParamsNonStreaming {
  return {
    model: config.model,
    store: false,
    stream: false,
    instructions: LIVE_EXTRACTION_INSTRUCTIONS,
    input: [
      {
        role: "user",
        content: buildInputContent(source),
      },
    ],
    reasoning: { effort: "low" },
    max_output_tokens: config.maxOutputTokens,
    truncation: "disabled",
    text: {
      format: {
        type: "json_schema",
        name: "termstrail_source_extraction",
        description:
          "Explicit source-linked claims from one synthetic vehicle quote source.",
        strict: true,
        schema: LIVE_MODEL_EXTRACTION_JSON_SCHEMA,
      },
    },
  };
}

function mapUsage(
  usage:
    | {
        input_tokens: number;
        input_tokens_details: {
          cached_tokens: number;
          cache_write_tokens: number;
        };
        output_tokens: number;
        output_tokens_details: { reasoning_tokens: number };
        total_tokens: number;
      }
    | undefined,
): LiveTokenUsage | undefined {
  if (!usage) return undefined;
  return {
    inputTokens: usage.input_tokens,
    cachedInputTokens: usage.input_tokens_details.cached_tokens,
    cacheWriteTokens: usage.input_tokens_details.cache_write_tokens,
    outputTokens: usage.output_tokens,
    reasoningTokens: usage.output_tokens_details.reasoning_tokens,
    totalTokens: usage.total_tokens,
  };
}

export class OpenAIResponsesTransport implements ResponsesTransport {
  private readonly client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({
      apiKey,
      maxRetries: 0,
      timeout: 60_000,
    });
  }

  async create(
    request: ResponseCreateParamsNonStreaming,
  ): Promise<LiveTransportResponse> {
    const response = await this.client.responses.create(request);
    const refusal = response.output
      .filter((item) => item.type === "message")
      .flatMap((item) => item.content)
      .find((item) => item.type === "refusal");

    return {
      responseId: response.id,
      returnedModel: response.model,
      status: response.status,
      errorCode: response.error?.code ?? undefined,
      incompleteReason: response.incomplete_details?.reason,
      refusal: refusal?.type === "refusal" ? refusal.refusal : undefined,
      outputText: response.output_text,
      usage: mapUsage(response.usage),
    };
  }
}
