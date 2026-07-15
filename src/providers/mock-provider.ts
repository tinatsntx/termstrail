import {
  sourceExtractionSchema,
  type SourceExtraction,
} from "../domain/schema";
import type {
  ExtractionProvider,
  ExtractionRequest,
} from "./extraction-provider";

export class MockExtractionProvider implements ExtractionProvider {
  readonly mode = "mock" as const;
  private readonly bySourceId: ReadonlyMap<string, SourceExtraction>;

  constructor(extractions: SourceExtraction[]) {
    this.bySourceId = new Map(
      extractions.map((extraction) => [
        extraction.sourceId,
        sourceExtractionSchema.parse(extraction),
      ]),
    );
  }

  async extract(request: ExtractionRequest): Promise<SourceExtraction> {
    const extraction = this.bySourceId.get(request.source.id);
    if (!extraction) {
      throw new Error(
        `No committed mock extraction exists for ${request.source.id}.`,
      );
    }

    return sourceExtractionSchema.parse(structuredClone(extraction));
  }
}
