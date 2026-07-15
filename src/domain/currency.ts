export function parseCurrencyToCents(input: string): number {
  const trimmed = input.trim();
  const parenthesized = /^\(.*\)$/.test(trimmed);
  const withoutParentheses = parenthesized
    ? trimmed.slice(1, -1).trim()
    : trimmed;
  const negative = parenthesized || /^-/.test(withoutParentheses);
  const normalized = withoutParentheses
    .replace(/^-/, "")
    .replace(/[$,\s]/g, "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);

  if (!match) {
    throw new Error(`Invalid currency value: ${input}`);
  }

  const dollars = Number(match[1]);
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  const total = dollars * 100 + cents;

  if (!Number.isSafeInteger(total)) {
    throw new Error(`Currency value exceeds safe integer range: ${input}`);
  }

  return negative ? -total : total;
}

export function applyPolarity(
  amountCents: number,
  polarity: "charge" | "discount",
): number {
  const absolute = Math.abs(amountCents);
  return polarity === "discount" ? -absolute : absolute;
}

export function formatCurrency(amountCents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: amountCents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}
