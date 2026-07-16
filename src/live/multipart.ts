import { LiveExtractionError } from "./errors";

function validateDeclaredLength(
  request: Request,
  maxBytes: number,
  message: string,
) {
  const raw = request.headers.get("content-length");
  if (raw === null) return;

  const declared = Number(raw);
  if (!Number.isSafeInteger(declared) || declared < 0) {
    throw new LiveExtractionError(
      "invalid_source",
      "The multipart Content-Length header is invalid.",
    );
  }
  if (declared > maxBytes) {
    throw new LiveExtractionError("source_too_large", message);
  }
}

export async function readMultipartFormDataWithinLimit(
  request: Request,
  maxBytes: number,
  limitMessage: string,
) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("The multipart byte limit must be a positive integer.");
  }
  validateDeclaredLength(request, maxBytes, limitMessage);
  if (!request.body) {
    throw new LiveExtractionError(
      "invalid_source",
      "The multipart request body is missing.",
    );
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      totalBytes += result.value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new LiveExtractionError("source_too_large", limitMessage);
      }
      chunks.push(result.value);
    }
  } catch (error) {
    if (error instanceof LiveExtractionError) throw error;
    throw new LiveExtractionError(
      "invalid_source",
      "The multipart request body could not be read.",
    );
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const headers = new Headers(request.headers);
  headers.delete("content-length");
  try {
    return await new Request(request.url, {
      method: request.method,
      headers,
      body: bytes,
    }).formData();
  } catch {
    throw new LiveExtractionError(
      "invalid_source",
      "The multipart form data could not be parsed.",
    );
  }
}
