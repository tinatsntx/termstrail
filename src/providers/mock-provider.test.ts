import { describe, expect, it } from "vitest";

import { canonicalExtractions, canonicalSources } from "../fixtures/canonical";
import { MockExtractionProvider } from "./mock-provider";

describe("committed mock extraction provider", () => {
  it("returns the schema-valid extraction for a known synthetic source", async () => {
    const provider = new MockExtractionProvider(canonicalExtractions);
    const extraction = await provider.extract({ source: canonicalSources[0] });

    expect(provider.mode).toBe("mock");
    expect(extraction.sourceId).toBe(canonicalSources[0].id);
    expect(extraction).not.toBe(canonicalExtractions[0]);
  });

  it("fails closed for a source without a committed fixture", async () => {
    const provider = new MockExtractionProvider(canonicalExtractions);
    await expect(
      provider.extract({
        source: { ...canonicalSources[0], id: "source-unknown" },
      }),
    ).rejects.toThrow("No committed mock extraction");
  });
});
