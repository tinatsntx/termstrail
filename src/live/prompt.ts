export const LIVE_EXTRACTION_INSTRUCTIONS = `You extract evidence from one synthetic vehicle quote source.

Return only claims explicitly visible in the supplied source. Do not calculate totals, compare prices, score coverage, judge fairness, give legal or financial advice, or infer unstated terms. Preserve a short exact excerpt for every claim. Monetary arithmetic fields must use a currency string plus matching integer cents. Mark a claim unresolved only when the source itself makes its meaning or condition unclear. Use 1-based page numbers for PDFs, no page number for images or pasted text, and concise locator labels. Put useful missing-term questions in clarificationPoints, but do not compose or send a message.`;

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
