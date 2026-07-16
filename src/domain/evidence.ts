import type {
  DealSnapshot,
  EvidenceClaim,
  EvidenceLink,
  SourceDocument,
} from "./schema";

export function linkFromClaim(claim: EvidenceClaim): EvidenceLink {
  return {
    claimId: claim.id,
    sourceId: claim.sourceId,
    locator: claim.locator,
    excerpt: claim.excerpt,
  };
}

export function validateClaimSources(
  sources: SourceDocument[],
  claims: EvidenceClaim[],
): string[] {
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const claimIds = new Set<string>();
  const issues: string[] = [];

  for (const claim of claims) {
    const source = sourceById.get(claim.sourceId);
    if (!source) {
      issues.push(
        `Claim ${claim.id} references unknown source ${claim.sourceId}.`,
      );
    } else if (
      (source.kind === "text" || source.kind === "response") &&
      !source.content.includes(claim.excerpt)
    ) {
      issues.push(
        `Claim ${claim.id} excerpt is not present in source ${claim.sourceId}.`,
      );
    } else if (source.kind === "image" && claim.locator.page !== undefined) {
      issues.push(`Image claim ${claim.id} cannot include a page number.`);
    } else if (source.kind === "pdf" && claim.locator.page === undefined) {
      issues.push(`PDF claim ${claim.id} must include a 1-based page number.`);
    }
    if (claimIds.has(claim.id)) {
      issues.push(`Duplicate claim id ${claim.id}.`);
    }
    claimIds.add(claim.id);
  }

  return issues;
}

export function validateSnapshotEvidence(snapshot: DealSnapshot): string[] {
  const claims = new Map(
    snapshot.evidenceClaims.map((claim) => [claim.id, claim]),
  );
  const sourceIds = new Set(snapshot.sourceIds);
  const issues: string[] = [];

  for (const finding of snapshot.findings) {
    for (const searchedSourceId of finding.searchedSourceIds ?? []) {
      if (!sourceIds.has(searchedSourceId)) {
        issues.push(
          `Finding ${finding.id} claims it searched unknown source ${searchedSourceId}.`,
        );
      }
    }
    for (const link of [...finding.evidence, ...finding.triggerEvidence]) {
      const claim = claims.get(link.claimId);
      if (!claim) {
        issues.push(
          `Finding ${finding.id} references unknown claim ${link.claimId}.`,
        );
        continue;
      }
      if (!sourceIds.has(link.sourceId) || link.sourceId !== claim.sourceId) {
        issues.push(
          `Finding ${finding.id} has an invalid source for claim ${claim.id}.`,
        );
      }
      if (
        link.locator.label !== claim.locator.label ||
        link.locator.page !== claim.locator.page
      ) {
        issues.push(
          `Finding ${finding.id} has a locator that does not match claim ${claim.id}.`,
        );
      }
      if (link.excerpt !== claim.excerpt) {
        issues.push(
          `Finding ${finding.id} has an excerpt that does not match claim ${claim.id}.`,
        );
      }
    }
  }

  return issues;
}
