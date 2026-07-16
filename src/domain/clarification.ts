import { formatCurrency } from "./currency";
import {
  clarificationDraftSchema,
  type ClarificationDraft,
  type DealSnapshot,
} from "./schema";
import { RECONCILIATION_TOLERANCE_CENTS } from "./reconcile";

export function buildClarificationDraft(
  snapshot: DealSnapshot,
  options: { id?: string } = {},
): ClarificationDraft {
  const actionable = snapshot.findings.filter(
    (finding) =>
      finding.category === "unexplained" || finding.unresolvedCondition,
  );
  const unexplained = snapshot.calculation.unexplainedCents;
  const statedTotal = snapshot.calculation.statedTotalCents;
  const questionByFindingId: Record<string, string> = {
    "finding-missing-apr": "The APR used for the monthly payment illustration.",
    "finding-missing-term": "The number of monthly payments.",
    "finding-missing-cash-separation":
      "Whether the written selling price is a cash price independent of financing.",
    "finding-missing-trade-separation":
      "Whether the written price is independent of any trade-in allowance or payoff.",
  };

  function questionForFinding(finding: DealSnapshot["findings"][number]) {
    const triggerClaimId = finding.triggerEvidence[0]?.claimId;
    const subject = snapshot.evidenceClaims.find(
      (claim) => claim.id === triggerClaimId,
    );
    if (finding.id.startsWith("finding-missing-protection-optionality")) {
      return `Whether the ${subject?.label ?? "itemized dealer product"} is optional and can be removed.`;
    }
    if (finding.id.startsWith("finding-missing-service-contract-optionality")) {
      return `Whether the ${subject?.label ?? "itemized service contract"} is optional and can be removed.`;
    }
    if (finding.id.startsWith("finding-missing-incentive-eligibility")) {
      return `Which eligibility conditions apply to the ${subject?.label ?? "stated incentive"}.`;
    }
    if (finding.unresolvedCondition && finding.evidence[0]) {
      const unresolvedClaim = snapshot.evidenceClaims.find(
        (claim) => claim.id === finding.evidence[0]?.claimId,
      );
      if (unresolvedClaim) {
        return `Please clarify the unresolved ${unresolvedClaim.label}.`;
      }
    }
    return questionByFindingId[finding.id] ?? finding.title;
  }
  const questions = actionable
    .filter((finding) => finding.unresolvedCondition)
    .map(questionForFinding);

  const messageParts = [
    `Hello, I’m reviewing the written terms for ${snapshot.reference}.`,
  ];

  if (actionable.length === 0) {
    return clarificationDraftSchema.parse({
      id: options.id ?? "draft-initial-demo",
      relatedFindingIds: [],
      message: `${messageParts[0]}\n\nThe supplied terms currently reconcile as documented, so TermsTrail has no unresolved clarification question. No message has been sent.`,
      generatedBy: "deterministic",
      deliveryState: "not_sent",
    });
  }

  if (
    unexplained !== null &&
    statedTotal !== null &&
    Math.abs(unexplained) > RECONCILIATION_TOLERANCE_CENTS
  ) {
    messageParts.push(
      unexplained > 0
        ? `Please provide an itemized explanation for the ${formatCurrency(Math.abs(unexplained))} difference between the stated ${formatCurrency(statedTotal)} out-the-door total and the ${formatCurrency(snapshot.calculation.calculatedTotalCents)} total supported by the listed items.`
        : `Please provide a written explanation for why the ${formatCurrency(snapshot.calculation.calculatedTotalCents)} supported line-item total exceeds the stated ${formatCurrency(statedTotal)} out-the-door total by ${formatCurrency(Math.abs(unexplained))}.`,
    );
  } else if (statedTotal === null) {
    messageParts.push(
      "Please provide a complete written, itemized out-the-door total for the supplied quote.",
    );
  }

  if (questions.length > 0) {
    messageParts.push(
      "Please also confirm in writing:",
      ...questions.map((question, index) => `${index + 1}. ${question}`),
    );
  }

  messageParts.push(
    "Please include a revised itemized total if any amount changes. Thank you.",
  );

  const message = messageParts.join("\n\n");

  return clarificationDraftSchema.parse({
    id: options.id ?? "draft-initial-demo",
    relatedFindingIds: actionable.map((finding) => finding.id),
    message,
    generatedBy: "deterministic",
    deliveryState: "not_sent",
  });
}
