import { describe, expect, it } from "vitest";

import { PROJECT } from "./project";

describe("project contract", () => {
  it("keeps the evidence-first product promise visible", () => {
    expect(PROJECT).toEqual({
      name: "TermsTrail",
      tagline: "Follow every number to its source.",
      hero: "See what the deal says—and what it does not.",
    });
  });
});
