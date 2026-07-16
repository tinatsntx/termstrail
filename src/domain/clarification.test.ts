import { describe, expect, it } from "vitest";

import { syntheticEvaluationFixtures } from "../evaluation/fixtures";
import { buildCanonicalDemo } from "../fixtures/canonical-demo";
import { MockExtractionProvider } from "../providers/mock-provider";
import { buildClarificationDraft } from "./clarification";
import { reconcileDeal } from "./reconcile";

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

  it("asks only the remaining questions after a response closes the arithmetic gap", async () => {
    const { response } = await buildCanonicalDemo();
    const draft = response.clarificationDraft;

    expect(draft.id).toBe("draft-response-demo");
    expect(draft.relatedFindingIds).toEqual([
      "finding-missing-apr",
      "finding-missing-service-contract-optionality",
    ]);
    expect(draft.message).toContain("APR");
    expect(draft.message).toMatch(/vehicle service contract/i);
    expect(draft.message).not.toContain("$0 difference");
    expect(draft.message).not.toContain("Ridgeway Protection Package");
    expect(draft.deliveryState).toBe("not_sent");
  });

  it("returns a valid never-sent no-question draft when nothing is actionable", async () => {
    const fixture = syntheticEvaluationFixtures.find(
      ({ id }) => id === "complete-quote",
    );
    expect(fixture).toBeDefined();
    if (!fixture) throw new Error("Complete evaluation fixture is required.");

    const provider = new MockExtractionProvider(fixture.extractions);
    const extractions = await Promise.all(
      fixture.sources.map((source) => provider.extract({ source })),
    );
    const snapshot = reconcileDeal(
      fixture.metadata,
      fixture.sources,
      extractions,
      { snapshotId: "snapshot-complete-clarification-test" },
    );
    const draft = buildClarificationDraft(snapshot, {
      id: "draft-complete-clarification-test",
    });

    expect(draft.relatedFindingIds).toEqual([]);
    expect(draft.message).toContain("no unresolved clarification question");
    expect(draft.message).toContain("No message has been sent");
    expect(draft.deliveryState).toBe("not_sent");
  });

  it("names the actual dealer product in the optionality question", () => {
    const fixture = syntheticEvaluationFixtures.find(
      (candidate) => candidate.id === "missing-product-optionality",
    )!;
    const snapshot = reconcileDeal(
      fixture.metadata,
      fixture.sources,
      fixture.extractions,
      { snapshotId: "snapshot-product-question" },
    );
    const draft = buildClarificationDraft(snapshot, {
      id: "draft-product-question",
    });

    expect(draft.message).toContain(
      "Whether the Evaluation Protection Package is optional and can be removed.",
    );
    expect(draft.message).not.toContain("Ridgeway Protection Package");
  });
});
