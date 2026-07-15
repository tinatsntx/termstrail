import type { SourceDocument, SourceExtraction } from "../domain/schema";

export interface ExtractionRequest {
  source: SourceDocument;
  bytes?: Uint8Array;
  trailSourceCount?: number;
  purpose?: string;
}

export interface ExtractionProvider {
  readonly mode: "mock" | "live";
  extract(request: ExtractionRequest): Promise<SourceExtraction>;
}
