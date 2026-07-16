export const LIVE_EXTRACTION_INSTRUCTIONS = `You extract evidence from one synthetic vehicle quote source.

Return only claims explicitly visible in the supplied source. Never create a claim for an unstated APR, finance term, down payment, eligibility rule, fee, amount, or condition. Preserve a short, exact, contiguous source excerpt for every claim and use the supplied default locator label. Use 1-based page numbers for PDFs and no page number for images or pasted text.

Set arithmeticRole to component_charge only for a stated line item that contributes to the quoted total, component_discount only for a discount explicitly subtracted from that total, and stated_total only for the source's quoted total. When the same price is repeated inside one source, make only the itemized worksheet occurrence an arithmetic component; repeated corroborating mentions must be informational so the amount is not double-counted. Use included or informational for rebates already included in a selling price and for financing illustrations. Polarity must agree with that role. Every claim that states a currency amount needs a currency-string value and matching integer amountCents, including included and informational claims.

Copy an explicit qualification into condition. Mark unresolved true only when the source itself leaves that claim's meaning or qualification unclear. Do not calculate totals, compare prices, score coverage, judge fairness, characterize fraud or legality, give legal or financial advice, or say whether anyone should buy or sign. Put concise missing-term questions in clarificationPoints, but do not compose or send a message.`;

export function buildLiveSourcePrompt(source: {
  name: string;
  kind: string;
  locatorLabel: string;
}) {
  return [
    "Extract source-linked vehicle quote evidence from this one source.",
    `Source name: ${source.name}`,
    `Source kind: ${source.kind}`,
    `Default locator label: ${source.locatorLabel}`,
  ].join("\n");
}
