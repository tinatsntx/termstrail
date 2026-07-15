import {
  dealSnapshotSchema,
  trailRevisionSchema,
  type DealSnapshot,
  type Finding,
  type TrailRevision,
} from "./schema";

function isOpenFinding(finding: Finding): boolean {
  return (
    finding.category === "missing" ||
    finding.category === "unexplained" ||
    finding.unresolvedCondition
  );
}

function assertPriorTrailIsPreserved(
  previous: DealSnapshot,
  current: DealSnapshot,
): void {
  const currentPrefix = current.sourceIds.slice(0, previous.sourceIds.length);
  if (JSON.stringify(currentPrefix) !== JSON.stringify(previous.sourceIds)) {
    throw new Error(
      "A revision must preserve every earlier source in its original order.",
    );
  }

  const currentClaims = new Map(
    current.evidenceClaims.map((claim) => [claim.id, claim]),
  );
  for (const priorClaim of previous.evidenceClaims) {
    const currentClaim = currentClaims.get(priorClaim.id);
    if (
      !currentClaim ||
      JSON.stringify(currentClaim) !== JSON.stringify(priorClaim)
    ) {
      throw new Error(
        `A revision cannot remove or alter earlier evidence claim ${priorClaim.id}.`,
      );
    }
  }
}

export function buildTrailRevision(
  previousInput: DealSnapshot,
  currentInput: DealSnapshot,
  options: { id?: string } = {},
): TrailRevision {
  const previous = dealSnapshotSchema.parse(previousInput);
  const current = dealSnapshotSchema.parse(currentInput);

  if (previous.id === current.id) {
    throw new Error("A revision requires distinct snapshot ids.");
  }

  assertPriorTrailIsPreserved(previous, current);

  const previousSourceIds = new Set(previous.sourceIds);
  const addedSourceIds = current.sourceIds.filter(
    (sourceId) => !previousSourceIds.has(sourceId),
  );
  if (addedSourceIds.length === 0) {
    throw new Error("A revision requires at least one added source.");
  }

  const previousFindings = new Map(
    previous.findings.map((finding) => [finding.id, finding]),
  );
  const currentFindings = new Map(
    current.findings.map((finding) => [finding.id, finding]),
  );

  const resolvedFindingIds = previous.findings
    .filter((finding) => {
      if (!isOpenFinding(finding)) return false;
      const currentFinding = currentFindings.get(finding.id);
      return !currentFinding || !isOpenFinding(currentFinding);
    })
    .map((finding) => finding.id);

  const changedFindingIds = current.findings
    .filter(
      (finding) =>
        finding.category === "changed" && !previousFindings.has(finding.id),
    )
    .map((finding) => finding.id);

  const newFindingIds = current.findings
    .filter(
      (finding) =>
        finding.category !== "changed" && !previousFindings.has(finding.id),
    )
    .map((finding) => finding.id);

  const stillUnresolvedFindingIds = previous.findings
    .filter((finding) => {
      if (!isOpenFinding(finding)) return false;
      const currentFinding = currentFindings.get(finding.id);
      return currentFinding ? isOpenFinding(currentFinding) : false;
    })
    .map((finding) => finding.id);

  return trailRevisionSchema.parse({
    id: options.id ?? "revision-demo-response",
    previousSnapshotId: previous.id,
    currentSnapshotId: current.id,
    addedSourceIds,
    resolvedFindingIds,
    newFindingIds,
    changedFindingIds,
    stillUnresolvedFindingIds,
  });
}
