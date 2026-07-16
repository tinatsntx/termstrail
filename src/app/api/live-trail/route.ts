import { NextResponse } from "next/server";
import { z } from "zod";

import { buildClarificationDraft } from "../../../domain/clarification";
import { reconcileDeal } from "../../../domain/reconcile";
import { buildTrailRevision } from "../../../domain/revision";
import { sourceDocumentSchema } from "../../../domain/schema";
import { loadLiveAiConfig, type LiveAiConfig } from "../../../live/config";
import {
  asLiveExtractionError,
  LiveExtractionError,
  type LiveExtractionErrorCode,
} from "../../../live/errors";
import { readMultipartFormDataWithinLimit } from "../../../live/multipart";
import { getLiveExtractionProvider } from "../../../live/provider-factory";
import { LIVE_SOURCE_LIMITS, prepareLiveSource } from "../../../live/source";
import type { ExtractionRequest } from "../../../providers/extraction-provider";
import { OpenAIExtractionProvider } from "../../../providers/openai-provider";

export const runtime = "nodejs";

const MAX_MULTIPART_BYTES =
  LIVE_SOURCE_LIMITS.pdfBytes * LIVE_SOURCE_LIMITS.sourcesPerTrail +
  1024 * 1024;
const SYNTHETIC_AUTHORIZATION = "I_CONFIRM_SYNTHETIC_ONLY";

const metadataSchema = z
  .object({
    dealer: z.string().trim().min(1).max(120),
    buyer: z.string().trim().min(1).max(120),
    vehicle: z.string().trim().min(1).max(160),
    reference: z.string().trim().min(1).max(120),
  })
  .strict();

const sourceDeclarationSchema = z
  .object({
    id: sourceDocumentSchema.shape.id,
    kind: z.enum(["pdf", "image", "text", "response"]),
    name: z.string().trim().min(1).max(120),
    locatorLabel: z.string().trim().min(1).max(80),
    content: z
      .string()
      .trim()
      .min(1)
      .max(LIVE_SOURCE_LIMITS.textCharacters)
      .optional(),
    fileField: z
      .string()
      .regex(/^file-[a-z0-9-]+$/)
      .optional(),
  })
  .strict()
  .superRefine((source, context) => {
    const isText = source.kind === "text" || source.kind === "response";
    if (isText && source.content === undefined) {
      context.addIssue({
        code: "custom",
        message: "Pasted text sources require content.",
        path: ["content"],
      });
    }
    if (isText && source.fileField !== undefined) {
      context.addIssue({
        code: "custom",
        message: "Pasted text sources cannot include a file field.",
        path: ["fileField"],
      });
    }
    if (!isText && source.fileField === undefined) {
      context.addIssue({
        code: "custom",
        message: "PDF and image sources require a file field.",
        path: ["fileField"],
      });
    }
    if (!isText && source.content !== undefined) {
      context.addIssue({
        code: "custom",
        message: "Binary source content is derived from the selected file.",
        path: ["content"],
      });
    }
  });

const trailManifestSchema = z
  .object({
    version: z.literal("1"),
    trailId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    synthetic: z.literal(true),
    syntheticAuthorization: z.literal(SYNTHETIC_AUTHORIZATION),
    purpose: z.string().trim().min(1).max(80),
    metadata: metadataSchema,
    sources: z
      .array(sourceDeclarationSchema)
      .min(1)
      .max(LIVE_SOURCE_LIMITS.sourcesPerTrail),
  })
  .strict()
  .superRefine((manifest, context) => {
    const ids = manifest.sources.map((source) => source.id);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        message: "Every source id must be unique within a trail.",
        path: ["sources"],
      });
    }
    const fileFields = manifest.sources.flatMap((source) =>
      source.fileField ? [source.fileField] : [],
    );
    if (new Set(fileFields).size !== fileFields.length) {
      context.addIssue({
        code: "custom",
        message: "Every file field must be unique within a trail.",
        path: ["sources"],
      });
    }
    const responseIndexes = manifest.sources.flatMap((source, index) =>
      source.kind === "response" ? [index] : [],
    );
    if (
      responseIndexes.length > 1 ||
      (responseIndexes.length === 1 &&
        (responseIndexes[0] !== manifest.sources.length - 1 ||
          manifest.sources.length < 2))
    ) {
      context.addIssue({
        code: "custom",
        message:
          "A trail may contain one later response, and it must be the final source.",
        path: ["sources"],
      });
    }
  });

type LiveTrailProvider = Pick<
  OpenAIExtractionProvider,
  "extractBatchWithMetadata" | "getBudgetStatus"
>;

interface LiveTrailDependencies {
  loadConfig(): LiveAiConfig;
  getProvider(config: LiveAiConfig): LiveTrailProvider;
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

function parseManifest(form: FormData) {
  const raw = form.get("manifest");
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new LiveExtractionError(
      "invalid_source",
      "A strict synthetic trail manifest is required.",
    );
  }

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new LiveExtractionError(
      "invalid_source",
      "The synthetic trail manifest is not valid JSON.",
    );
  }
  const parsed = trailManifestSchema.safeParse(value);
  if (!parsed.success) {
    throw new LiveExtractionError(
      "invalid_source",
      parsed.error.issues[0]?.message ?? "The trail manifest is invalid.",
    );
  }
  return parsed.data;
}

function requestForSource(
  form: FormData,
  declaration: z.infer<typeof sourceDeclarationSchema>,
  sourceCount: number,
  purpose: string,
): ExtractionRequest {
  if (declaration.kind === "text" || declaration.kind === "response") {
    return {
      source: sourceDocumentSchema.parse({
        id: declaration.id,
        name: declaration.name,
        kind: declaration.kind,
        mimeType: "text/plain",
        locatorLabel: declaration.locatorLabel,
        content: declaration.content,
        synthetic: true,
      }),
      trailSourceCount: sourceCount,
      purpose,
    };
  }

  const file = form.get(declaration.fileField!);
  if (!(file instanceof File)) {
    throw new LiveExtractionError(
      "invalid_source",
      `The file for ${declaration.name} is missing.`,
    );
  }
  const expectedKind = file.type === "application/pdf" ? "pdf" : "image";
  if (expectedKind !== declaration.kind) {
    throw new LiveExtractionError(
      "unsupported_source",
      `The declared source kind for ${declaration.name} does not match the selected file.`,
    );
  }

  return {
    source: sourceDocumentSchema.parse({
      id: declaration.id,
      name: file.name,
      kind: declaration.kind,
      mimeType: file.type,
      locatorLabel: declaration.locatorLabel,
      content: `SYNTHETIC ${declaration.kind.toUpperCase()} INPUT — ${file.name}`,
      synthetic: true,
    }),
    bytes: new Uint8Array(),
    trailSourceCount: sourceCount,
    purpose,
  };
}

async function materializeRequest(
  form: FormData,
  declaration: z.infer<typeof sourceDeclarationSchema>,
  sourceCount: number,
  purpose: string,
) {
  const request = requestForSource(form, declaration, sourceCount, purpose);
  if (declaration.kind === "pdf" || declaration.kind === "image") {
    const file = form.get(declaration.fileField!);
    if (!(file instanceof File)) {
      throw new LiveExtractionError("invalid_source", "A file is required.");
    }
    request.bytes = new Uint8Array(await file.arrayBuffer());
  }
  return request;
}

export function createLiveTrailPostHandler(
  dependencies: LiveTrailDependencies = {
    loadConfig: loadLiveAiConfig,
    getProvider: getLiveExtractionProvider,
  },
) {
  return async function handleLiveTrail(request: Request) {
    try {
      const config = dependencies.loadConfig();
      if (
        !request.headers.get("content-type")?.startsWith("multipart/form-data")
      ) {
        throw new LiveExtractionError(
          "invalid_source",
          "Synthetic trail intake requires multipart form data.",
        );
      }

      const form = await readMultipartFormDataWithinLimit(
        request,
        MAX_MULTIPART_BYTES,
        "The synthetic trail upload exceeds the maximum request size.",
      );
      const manifest = parseManifest(form);
      const requests = await Promise.all(
        manifest.sources.map((source) =>
          materializeRequest(
            form,
            source,
            manifest.sources.length,
            manifest.purpose,
          ),
        ),
      );

      // Validate every source before a provider is allowed to receive any one
      // of them. A malformed later file therefore cannot follow a paid call.
      await Promise.all(requests.map((source) => prepareLiveSource(source)));

      const activeProvider = dependencies.getProvider(config);
      const outcomes = await activeProvider.extractBatchWithMetadata(requests);

      const sources = requests.map((source) => source.source);
      const extractions = outcomes.map((outcome) => outcome.extraction);
      const hasResponse = sources.at(-1)?.kind === "response";
      const snapshotId = hasResponse
        ? `snapshot-${manifest.trailId}-revised`
        : `snapshot-${manifest.trailId}-initial`;
      const snapshot = reconcileDeal(manifest.metadata, sources, extractions, {
        snapshotId,
      });
      const clarificationDraft = buildClarificationDraft(snapshot, {
        id: `draft-${manifest.trailId}-${hasResponse ? "revised" : "initial"}`,
      });

      let previousSnapshot;
      let revision;
      if (hasResponse) {
        previousSnapshot = reconcileDeal(
          manifest.metadata,
          sources.slice(0, -1),
          extractions.slice(0, -1),
          { snapshotId: `snapshot-${manifest.trailId}-before-response` },
        );
        revision = buildTrailRevision(previousSnapshot, snapshot);
      }

      return NextResponse.json(
        {
          ok: true,
          trailId: manifest.trailId,
          sources,
          sourceRuns: outcomes.map((outcome) => ({
            sourceId: outcome.extraction.sourceId,
            sourceHash: outcome.sourceHash,
            cacheKey: outcome.cacheKey,
            cacheHit: outcome.cacheHit,
            liveCallMade: outcome.liveCallMade,
            responseId: outcome.responseId,
            usage: outcome.usage,
            estimatedCostUsd: outcome.estimatedCostUsd,
          })),
          snapshot,
          clarificationDraft,
          previousSnapshot,
          revision,
          budget: activeProvider.getBudgetStatus(),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (error) {
      const liveError = asLiveExtractionError(error);
      return NextResponse.json(
        {
          ok: false,
          error: { code: liveError.code, message: liveError.message },
        },
        {
          status: statusFor(liveError.code),
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
  };
}

export const POST = createLiveTrailPostHandler();
