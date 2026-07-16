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
    "finding-missing-protection-optionality":
      "Whether the Ridgeway Protection Package is optional and can be removed.",
    "finding-missing-service-contract-optionality":
      "Whether the vehicle service contract is optional and can be removed.",
    "finding-missing-incentive-eligibility":
      "Which eligibility conditions apply to the stated incentive.",
    "finding-missing-cash-separation":
      "Whether the written selling price is a cash price independent of financing.",
    "finding-missing-trade-separation":
      "Whether the written price is independent of any trade-in allowance or payoff.",
  };
  const questions = actionable
    .filter((finding) => finding.unresolvedCondition)
    .map((finding) => questionByFindingId[finding.id] ?? finding.title);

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
      `Please provide an itemized explanation for the ${formatCurrency(Math.abs(unexplained))} difference between the stated ${formatCurrency(statedTotal)} out-the-door total and the ${formatCurrency(snapshot.calculation.calculatedTotalCents)} total supported by the listed items.`,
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
