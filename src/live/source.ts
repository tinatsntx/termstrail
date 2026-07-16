import { createHash } from "node:crypto";

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { sourceDocumentSchema, type SourceDocument } from "../domain/schema";
import type { ExtractionRequest } from "../providers/extraction-provider";
import { LiveExtractionError } from "./errors";

export const LIVE_SOURCE_LIMITS = {
  sourcesPerTrail: 4,
  textCharacters: 10_000,
  pdfBytes: 8 * 1024 * 1024,
  pdfPages: 10,
  imageBytes: 5 * 1024 * 1024,
} as const;

export type PreparedLiveSource =
  | {
      source: SourceDocument;
      sourceHash: string;
      payload: { kind: "text"; text: string };
      estimatedInputTokens: number;
    }
  | {
      source: SourceDocument;
      sourceHash: string;
      payload: {
        kind: "pdf";
        bytes: Uint8Array;
        filename: string;
        mimeType: "application/pdf";
        pageCount: number;
      };
      estimatedInputTokens: number;
    }
  | {
      source: SourceDocument;
      sourceHash: string;
      payload: {
        kind: "image";
        bytes: Uint8Array;
        mimeType: "image/jpeg" | "image/png";
      };
      estimatedInputTokens: number;
    };

export function normalizeLiveText(text: string) {
  return text
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

function sha256(value: Uint8Array | string) {
  return createHash("sha256").update(value).digest("hex");
}

export function createExtractionCacheKey(identity: {
  sourceHash: string;
  sourceName: string;
  sourceKind: SourceDocument["kind"];
  sourceMimeType: string;
  locatorLabel: string;
  model: string;
  maxOutputTokens: number;
  promptVersion: string;
  schemaVersion: string;
}) {
  return sha256(
    JSON.stringify({
      sourceHash: identity.sourceHash,
      sourceName: identity.sourceName,
      sourceKind: identity.sourceKind,
      sourceMimeType: identity.sourceMimeType,
      locatorLabel: identity.locatorLabel,
      model: identity.model,
      maxOutputTokens: identity.maxOutputTokens,
      promptVersion: identity.promptVersion,
      schemaVersion: identity.schemaVersion,
    }),
  );
}

function hasPrefix(bytes: Uint8Array, expected: number[]) {
  return expected.every((value, index) => bytes[index] === value);
}

async function countPdfPages(bytes: Uint8Array) {
  const loadingTask = getDocument({
    data: Uint8Array.from(bytes),
    stopAtErrors: true,
    useWorkerFetch: false,
    useWasm: false,
  });
  try {
    const document = await loadingTask.promise;
    return document.numPages;
  } catch {
    throw new LiveExtractionError(
      "invalid_source",
      "The PDF could not be opened safely. Password-protected or malformed PDFs are not supported.",
    );
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}

function validateRequestBoundary(request: ExtractionRequest) {
  const parsedSource = sourceDocumentSchema.safeParse(request.source);
  if (!parsedSource.success) {
    throw new LiveExtractionError(
      "invalid_source",
      "The source metadata is invalid.",
    );
  }
  const source = parsedSource.data;
  if (!source.synthetic) {
    throw new LiveExtractionError(
      "real_data_forbidden",
      "This build accepts synthetic demonstration material only.",
    );
  }

  const sourceCount = request.trailSourceCount ?? 1;
  if (
    !Number.isInteger(sourceCount) ||
    sourceCount < 1 ||
    sourceCount > LIVE_SOURCE_LIMITS.sourcesPerTrail
  ) {
    throw new LiveExtractionError(
      "source_limit",
      `A trail can contain at most ${LIVE_SOURCE_LIMITS.sourcesPerTrail} sources.`,
    );
  }

  return source;
}

export async function prepareLiveSource(
  request: ExtractionRequest,
): Promise<PreparedLiveSource> {
  const source = validateRequestBoundary(request);

  if (source.kind === "text" || source.kind === "response") {
    if (request.bytes !== undefined) {
      throw new LiveExtractionError(
        "invalid_source",
        "Pasted text cannot include a binary payload.",
      );
    }

    const text = normalizeLiveText(source.content);
    if (text.length === 0) {
      throw new LiveExtractionError(
        "invalid_source",
        "Pasted text cannot be empty.",
      );
    }
    if (text.length > LIVE_SOURCE_LIMITS.textCharacters) {
      throw new LiveExtractionError(
        "source_too_large",
        `Pasted text is limited to ${LIVE_SOURCE_LIMITS.textCharacters.toLocaleString()} characters.`,
      );
    }

    return {
      source: { ...source, content: text },
      sourceHash: sha256(text),
      payload: { kind: "text", text },
      estimatedInputTokens: Math.ceil(text.length / 3),
    };
  }

  if (!request.bytes || request.bytes.byteLength === 0) {
    throw new LiveExtractionError(
      "invalid_source",
      "PDF and image sources require file bytes.",
    );
  }

  const bytes = Uint8Array.from(request.bytes);

  if (source.kind === "pdf") {
    if (
      source.mimeType !== "application/pdf" ||
      !hasPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])
    ) {
      throw new LiveExtractionError(
        "unsupported_source",
        "The selected file is not a valid PDF.",
      );
    }
    if (bytes.byteLength > LIVE_SOURCE_LIMITS.pdfBytes) {
      throw new LiveExtractionError(
        "source_too_large",
        "PDF files are limited to 8 MiB.",
      );
    }

    const pageCount = await countPdfPages(bytes);
    if (pageCount > LIVE_SOURCE_LIMITS.pdfPages) {
      throw new LiveExtractionError(
        "page_limit",
        `PDF files are limited to ${LIVE_SOURCE_LIMITS.pdfPages} pages.`,
      );
    }

    return {
      source,
      sourceHash: sha256(bytes),
      payload: {
        kind: "pdf",
        bytes,
        filename: source.name,
        mimeType: "application/pdf",
        pageCount,
      },
      estimatedInputTokens: pageCount * 4_000,
    };
  }

  if (source.kind !== "image") {
    throw new LiveExtractionError(
      "unsupported_source",
      `Live extraction does not support source kind ${source.kind}.`,
    );
  }

  const validJpeg =
    source.mimeType === "image/jpeg" && hasPrefix(bytes, [0xff, 0xd8, 0xff]);
  const validPng =
    source.mimeType === "image/png" &&
    hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  if (!validJpeg && !validPng) {
    throw new LiveExtractionError(
      "unsupported_source",
      "Images must be valid JPEG or PNG files.",
    );
  }
  if (bytes.byteLength > LIVE_SOURCE_LIMITS.imageBytes) {
    throw new LiveExtractionError(
      "source_too_large",
      "JPEG and PNG files are limited to 5 MiB.",
    );
  }

  const mimeType = validJpeg ? "image/jpeg" : "image/png";

  return {
    source,
    sourceHash: sha256(bytes),
    payload: {
      kind: "image",
      bytes,
      mimeType,
    },
    estimatedInputTokens: 5_000,
  };
}

export function normalizeLivePurpose(purpose: string | undefined) {
  const value = (purpose ?? "single-source-smoke").trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,79}$/.test(value)) {
    throw new LiveExtractionError(
      "invalid_source",
      "The live extraction purpose is invalid.",
    );
  }
  return value;
}
