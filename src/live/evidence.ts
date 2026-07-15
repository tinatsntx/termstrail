import type { SourceExtraction } from "../domain/schema";
import type { PreparedLiveSource } from "./source";

export function validateLiveEvidenceReferences(
  source: PreparedLiveSource,
  extraction: SourceExtraction,
) {
  const issues: string[] = [];
  const claimIds = new Set<string>();

  if (extraction.sourceId !== source.source.id) {
    issues.push("The extraction references the wrong source.");
  }

  for (const claim of extraction.claims) {
    if (claim.sourceId !== source.source.id) {
      issues.push(`Claim ${claim.id} references the wrong source.`);
    }
    if (claimIds.has(claim.id)) {
      issues.push(`Claim ${claim.id} is duplicated.`);
    }
    claimIds.add(claim.id);

    if (source.payload.kind === "text") {
      if (claim.locator.page !== undefined) {
        issues.push(`Text claim ${claim.id} cannot include a page number.`);
      }
      if (!source.payload.text.includes(claim.excerpt)) {
        issues.push(
          `Claim ${claim.id} does not contain an exact excerpt from the pasted text.`,
        );
      }
    } else if (source.payload.kind === "image") {
      if (claim.locator.page !== undefined) {
        issues.push(`Image claim ${claim.id} cannot include a page number.`);
      }
    } else if (
      claim.locator.page === undefined ||
      claim.locator.page > source.payload.pageCount
    ) {
      issues.push(
        `PDF claim ${claim.id} does not reference a valid 1-based page.`,
      );
    }
  }

  return issues;
}
