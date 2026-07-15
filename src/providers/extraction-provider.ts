import type { SourceDocument, SourceExtraction } from "../domain/schema";

export interface ExtractionProvider {
  readonly mode: "mock" | "live";
  extract(source: SourceDocument): Promise<SourceExtraction>;
}
