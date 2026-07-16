import { NextResponse } from "next/server";

import { sourceDocumentSchema } from "../../../domain/schema";
import { MemoryLiveExtractionCache } from "../../../live/cache";
import { loadLiveAiConfig, type LiveAiConfig } from "../../../live/config";
import {
  asLiveExtractionError,
  LiveExtractionError,
  type LiveExtractionErrorCode,
} from "../../../live/errors";
import { OpenAIResponsesTransport } from "../../../live/openai-transport";
import { JsonlLiveRunLog } from "../../../live/run-log";
import { LIVE_SOURCE_LIMITS } from "../../../live/source";
import { OpenAIExtractionProvider } from "../../../providers/openai-provider";

export const runtime = "nodejs";

const MAX_MULTIPART_BYTES = LIVE_SOURCE_LIMITS.pdfBytes + 256 * 1024;
let provider: OpenAIExtractionProvider | undefined;

type LiveRouteProvider = Pick<
  OpenAIExtractionProvider,
  "extractWithMetadata" | "getBudgetStatus"
>;

interface LiveRouteDependencies {
  loadConfig(): LiveAiConfig;
  getProvider(config: LiveAiConfig): LiveRouteProvider;
}

function getProvider(config: LiveAiConfig) {
  provider ??= new OpenAIExtractionProvider(
    config,
    new OpenAIResponsesTransport(config.apiKey),
    new MemoryLiveExtractionCache(),
    new JsonlLiveRunLog(config.runLogPath),
  );
  return provider;
}

function requiredText(form: FormData, field: string) {
  const value = form.get(field);
  if (typeof value !== "string" || value.trim() === "") {
    throw new LiveExtractionError(
      "invalid_source",
      `The ${field} field is required.`,
    );
  }
  return value.trim();
}

function optionalText(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function parseSourceCount(value: string | undefined) {
  if (value === undefined) return 1;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new LiveExtractionError(
      "source_limit",
      "The trail source count must be an integer.",
    );
  }
  return parsed;
}

function parseSourceDocument(value: unknown) {
  const parsed = sourceDocumentSchema.safeParse(value);
  if (!parsed.success) {
    throw new LiveExtractionError(
      "invalid_source",
      "The source metadata is invalid.",
    );
  }
  return parsed.data;
}

async function extractionRequest(form: FormData) {
  if (form.get("synthetic") !== "true") {
    throw new LiveExtractionError(
      "real_data_forbidden",
      "This private build accepts synthetic demonstration material only.",
    );
  }

  const id = requiredText(form, "id");
  const inputKind = requiredText(form, "kind");
  const purpose = optionalText(form, "purpose");
  const trailSourceCount = parseSourceCount(
    optionalText(form, "trailSourceCount"),
  );

  if (inputKind === "text" || inputKind === "response") {
    const content = requiredText(form, "content");
    const source = parseSourceDocument({
      id,
      name: optionalText(form, "name") ?? "synthetic-pasted-text.txt",
      kind: inputKind,
      mimeType: "text/plain",
      locatorLabel:
        optionalText(form, "locatorLabel") ??
        (inputKind === "response" ? "Dealer response" : "Pasted text"),
      content,
      synthetic: true,
    });
    return { source, trailSourceCount, purpose };
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    throw new LiveExtractionError(
      "invalid_source",
      "A PDF, JPEG, or PNG file is required.",
    );
  }

  const kind = file.type === "application/pdf" ? "pdf" : "image";
  if ((inputKind !== "pdf" && inputKind !== "image") || inputKind !== kind) {
    throw new LiveExtractionError(
      "unsupported_source",
      "The declared source kind does not match the selected file.",
    );
  }
  const source = parseSourceDocument({
    id,
    name: file.name,
    kind,
    mimeType: file.type,
    locatorLabel:
      optionalText(form, "locatorLabel") ??
      (kind === "pdf" ? "PDF page" : "Image"),
    content: `SYNTHETIC ${kind.toUpperCase()} INPUT — ${file.name}`,
    synthetic: true,
  });
  return {
    source,
    bytes: new Uint8Array(await file.arrayBuffer()),
    trailSourceCount,
    purpose,
  };
}

function statusFor(code: LiveExtractionErrorCode) {
  if (code === "live_disabled" || code === "missing_api_key") return 503;
  if (code === "ci_forbidden") return 403;
  if (code === "source_too_large" || code === "page_limit") return 413;
  if (code === "call_limit" || code === "spend_limit") return 429;
  if (
    code === "provider_failed" ||
    code === "provider_incomplete" ||
    code === "provider_refused" ||
    code === "invalid_structured_output" ||
    code === "invalid_evidence_references"
  ) {
    return 502;
  }
  if (code === "invalid_live_config" || code === "run_log_failed") return 500;
  return 422;
}

export function createLiveExtractionPostHandler(
  dependencies: LiveRouteDependencies = {
    loadConfig: loadLiveAiConfig,
    getProvider,
  },
) {
  return async function handleLiveExtraction(request: Request) {
    try {
      const config = dependencies.loadConfig();
      const contentLength = Number(request.headers.get("content-length") ?? 0);
      if (contentLength > MAX_MULTIPART_BYTES) {
        throw new LiveExtractionError(
          "source_too_large",
          "The upload exceeds the maximum request size.",
        );
      }
      if (
        !request.headers.get("content-type")?.startsWith("multipart/form-data")
      ) {
        throw new LiveExtractionError(
          "invalid_source",
          "Live extraction requires multipart form data.",
        );
      }

      const form = await request.formData();
      const activeProvider = dependencies.getProvider(config);
      const outcome = await activeProvider.extractWithMetadata(
        await extractionRequest(form),
      );

      return NextResponse.json(
        {
          ok: true,
          sourceHash: outcome.sourceHash,
          cacheKey: outcome.cacheKey,
          cacheHit: outcome.cacheHit,
          liveCallMade: outcome.liveCallMade,
          responseId: outcome.responseId,
          usage: outcome.usage,
          estimatedCostUsd: outcome.estimatedCostUsd,
          extraction: outcome.extraction,
          budget: activeProvider.getBudgetStatus(),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (error) {
      const liveError = asLiveExtractionError(error);
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: liveError.code,
            message: liveError.message,
          },
        },
        {
          status: statusFor(liveError.code),
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
  };
}

export const POST = createLiveExtractionPostHandler();
