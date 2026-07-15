import { describe, expect, it } from "vitest";

import { buildCanonicalDemo } from "../fixtures/canonical-demo";

describe("buyer-controlled clarification draft", () => {
  it("ties every question to an unresolved finding and never marks the draft sent", async () => {
    const { clarificationDraft, snapshot } = await buildCanonicalDemo();
    const actionableIds = snapshot.findings
      .filter(
        (finding) =>
          finding.category === "unexplained" || finding.unresolvedCondition,
      )
      .map((finding) => finding.id);

    expect(clarificationDraft.relatedFindingIds).toEqual(actionableIds);
    expect(clarificationDraft.deliveryState).toBe("not_sent");
    expect(clarificationDraft.generatedBy).toBe("deterministic");
    expect(clarificationDraft.message).toContain("$2,220 difference");
    expect(clarificationDraft.message).toContain("APR");
    expect(clarificationDraft.message).toContain("number of monthly payments");
    expect(clarificationDraft.message).toContain("optional and can be removed");
  });
});
