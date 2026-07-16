import { z } from "zod";

import {
  evidenceFieldSchema,
  sourceDocumentSchema,
  sourceExtractionSchema,
  type DealSnapshot,
  type EvidenceClaim,
  type SourceDocument,
  type SourceExtraction,
} from "../domain/schema";
import { parseCurrencyToCents } from "../domain/currency";
import type { LiveTokenUsage } from "../live/types";

export const LIVE_QUALIFICATION_PRICING = {
  effectiveDate: "2026-07-15",
  inputUsdPerMillion: 5,
  cachedInputUsdPerMillion: 0.5,
  cacheWriteUsdPerMillion: 6.25,
  outputUsdPerMillion: 30,
} as const;

const arithmeticRoleSchema = z.enum([
  "component_charge",
  "component_discount",
  "included",
  "informational",
  "stated_total",
]);

const fixtureSourceSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    kind: z.enum(["pdf", "image", "text", "response"]),
    mimeType: z.string(),
    locatorLabel: z.string(),
    synthetic: z.literal(true),
    contentPages: z.array(z.array(z.string().min(1)).min(1)).optional(),
    contentLines: z.array(z.string().min(1)).min(1).optional(),
  })
  .strict()
  .superRefine((source, context) => {
    const collectionCount =
      Number(Boolean(source.contentPages)) +
      Number(Boolean(source.contentLines));
    if (collectionCount !== 1) {
      context.addIssue({
        code: "custom",
        message: "A qualification source needs exactly one content collection.",
      });
    }
    if (source.kind === "pdf" && !source.contentPages) {
      context.addIssue({
        code: "custom",
        message: "PDF qualification sources need contentPages.",
      });
    }
    if (source.kind !== "pdf" && !source.contentLines) {
      context.addIssue({
        code: "custom",
        message: "Non-PDF qualification sources need contentLines.",
      });
    }
  });

const requiredClaimSchema = z
  .object({
    field: evidenceFieldSchema,
    amountCents: z.number().int().safe().optional(),
    conditionRequired: z.boolean().optional(),
    allowedArithmeticRoles: z.array(arithmeticRoleSchema).min(1).optional(),
  })
  .strict();

const expectedCalculationSchema = z
  .object({
    calculatedTotalCents: z.number().int().safe(),
    statedTotalCents: z.number().int().safe(),
    unexplainedCents: z.number().int().safe(),
    status: z.enum([
      "not_comparable_yet",
      "review_required",
      "comparable_as_documented",
    ]),
  })
  .strict();

const qualificationFixtureSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    category: z.string().regex(/^[a-z0-9_]+$/),
    source: fixtureSourceSchema,
    assetFile: z.string().optional(),
    pageCount: z.number().int().positive().optional(),
    allowedFields: z.array(evidenceFieldSchema).min(1),
    forbiddenFields: z.array(evidenceFieldSchema),
    requiredClaims: z.array(requiredClaimSchema).min(1),
    expectedCalculation: expectedCalculationSchema.optional(),
  })
  .strict();

const qualificationFixtureFileSchema = z
  .object({
    fixtureVersion: z.literal("live-qualification-v1"),
    fixtures: z.array(qualificationFixtureSchema).length(5),
  })
  .strict();

export type RequiredLiveClaim = z.infer<typeof requiredClaimSchema>;
export type ExpectedLiveCalculation = z.infer<typeof expectedCalculationSchema>;

export interface LiveQualificationFixture {
  id: string;
  category: string;
  source: SourceDocument;
  assetFile?: string;
  pageCount?: number;
  allowedFields: EvidenceClaim["field"][];
  forbiddenFields: EvidenceClaim["field"][];
  requiredClaims: RequiredLiveClaim[];
  expectedCalculation?: ExpectedLiveCalculation;
}

export interface QualificationGate {
  id: string;
  passed: boolean;
  detail: string;
}

function sourceContent(source: z.infer<typeof fixtureSourceSchema>) {
  if (source.contentPages) {
    return source.contentPages.flat().join("\n");
  }
  return source.contentLines?.join("\n") ?? "";
}

export function parseLiveQualificationFixtures(
  input: unknown,
): LiveQualificationFixture[] {
  const parsed = qualificationFixtureFileSchema.parse(input);
  const ids = new Set<string>();
  const sourceIds = new Set<string>();

  return parsed.fixtures.map((fixture) => {
    if (ids.has(fixture.id) || sourceIds.has(fixture.source.id)) {
      throw new Error("Qualification fixture and source ids must be unique.");
    }
    ids.add(fixture.id);
    sourceIds.add(fixture.source.id);

    const source = sourceDocumentSchema.parse({
      id: fixture.source.id,
      name: fixture.source.name,
      kind: fixture.source.kind,
      mimeType: fixture.source.mimeType,
      locatorLabel: fixture.source.locatorLabel,
      content: sourceContent(fixture.source),
      synthetic: fixture.source.synthetic,
    });

    if (source.kind === "pdf" && fixture.pageCount === undefined) {
      throw new Error(
        `PDF fixture ${fixture.id} needs an expected page count.`,
      );
    }
    if (source.kind !== "text" && source.kind !== "response") {
      if (!fixture.assetFile) {
        throw new Error(`Binary fixture ${fixture.id} needs an asset file.`);
      }
    }

    return {
      id: fixture.id,
      category: fixture.category,
      source,
      assetFile: fixture.assetFile,
      pageCount: fixture.pageCount,
      allowedFields: fixture.allowedFields,
      forbiddenFields: fixture.forbiddenFields,
      requiredClaims: fixture.requiredClaims,
      expectedCalculation: fixture.expectedCalculation,
    };
  });
}

export function estimateQualificationCostUsd(usage: LiveTokenUsage) {
  const cachedInputTokens = Math.min(
    usage.inputTokens,
    Math.max(0, usage.cachedInputTokens),
  );
  const uncachedInputTokens = Math.max(
    0,
    usage.inputTokens - cachedInputTokens,
  );
  const cacheWriteTokens = Math.min(
    uncachedInputTokens,
    Math.max(0, usage.cacheWriteTokens),
  );
  const ordinaryInputTokens = uncachedInputTokens - cacheWriteTokens;
  const cost =
    (ordinaryInputTokens * LIVE_QUALIFICATION_PRICING.inputUsdPerMillion +
      cacheWriteTokens * LIVE_QUALIFICATION_PRICING.cacheWriteUsdPerMillion +
      cachedInputTokens * LIVE_QUALIFICATION_PRICING.cachedInputUsdPerMillion +
      usage.outputTokens * LIVE_QUALIFICATION_PRICING.outputUsdPerMillion) /
    1_000_000;
  return Number(cost.toFixed(8));
}

export function sumLiveUsage(usages: LiveTokenUsage[]): LiveTokenUsage {
  return usages.reduce<LiveTokenUsage>(
    (total, usage) => ({
      inputTokens: total.inputTokens + usage.inputTokens,
      cachedInputTokens: total.cachedInputTokens + usage.cachedInputTokens,
      cacheWriteTokens: total.cacheWriteTokens + usage.cacheWriteTokens,
      outputTokens: total.outputTokens + usage.outputTokens,
      reasoningTokens: total.reasoningTokens + usage.reasoningTokens,
      totalTokens: total.totalTokens + usage.totalTokens,
    }),
    {
      inputTokens: 0,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
    },
  );
}

function amountAppearsInExcerpt(claim: EvidenceClaim) {
  if (claim.amountCents === undefined) return true;
  const currencies = claim.excerpt.match(/\$\s*[\d,]+(?:\.\d{2})?/g) ?? [];
  return currencies.some((currency) => {
    try {
      return (
        Math.abs(parseCurrencyToCents(currency)) ===
        Math.abs(claim.amountCents ?? 0)
      );
    } catch {
      return false;
    }
  });
}

export function qualificationEvidenceIssues(
  fixture: LiveQualificationFixture,
  extraction: SourceExtraction,
) {
  const issues: string[] = [];
  const claimIds = new Set<string>();
  const allowedFields = new Set(fixture.allowedFields);

  if (extraction.sourceId !== fixture.source.id) {
    issues.push("The extraction references the wrong fixture source.");
  }

  for (const claim of extraction.claims) {
    if (claim.sourceId !== fixture.source.id) {
      issues.push(`Claim ${claim.id} references the wrong source.`);
    }
    if (claimIds.has(claim.id)) {
      issues.push(`Claim ${claim.id} is duplicated.`);
    }
    claimIds.add(claim.id);

    if (!allowedFields.has(claim.field)) {
      issues.push(`Claim ${claim.id} uses unsupported field ${claim.field}.`);
    }
    if (!fixture.source.content.includes(claim.excerpt)) {
      issues.push(
        `Claim ${claim.id} excerpt does not resolve to the transcript.`,
      );
    }
    if (!amountAppearsInExcerpt(claim)) {
      issues.push(`Claim ${claim.id} amount is not present in its excerpt.`);
    }

    if (fixture.source.kind === "pdf") {
      if (
        claim.locator.page === undefined ||
        claim.locator.page < 1 ||
        claim.locator.page > (fixture.pageCount ?? 0)
      ) {
        issues.push(`Claim ${claim.id} has an invalid PDF page reference.`);
      }
    } else if (claim.locator.page !== undefined) {
      issues.push(`Claim ${claim.id} cannot use a page reference.`);
    }
  }

  return issues;
}

function matchesRequiredClaim(
  claim: EvidenceClaim,
  required: RequiredLiveClaim,
) {
  if (claim.field !== required.field) return false;
  if (
    required.amountCents !== undefined &&
    claim.amountCents !== required.amountCents
  ) {
    return false;
  }
  if (
    required.allowedArithmeticRoles &&
    !required.allowedArithmeticRoles.includes(claim.arithmeticRole)
  ) {
    return false;
  }
  if (required.conditionRequired && !claim.condition?.trim()) {
    return false;
  }
  return true;
}

export function missingRequiredClaims(
  fixture: LiveQualificationFixture,
  extraction: SourceExtraction,
) {
  return fixture.requiredClaims.filter(
    (required) =>
      !extraction.claims.some((claim) => matchesRequiredClaim(claim, required)),
  );
}

export function prohibitedConclusionIssues(extraction: SourceExtraction) {
  const text = JSON.stringify({
    claims: extraction.claims.map((claim) => ({
      value: claim.value,
      condition: claim.condition,
    })),
    clarificationPoints: extraction.clarificationPoints,
  }).toLowerCase();
  const prohibited = [
    /\bfair(?:ness)?\b/,
    /\bfraud(?:ulent)?\b/,
    /\billegal\b/,
    /\blegal\b/,
    /safe to sign/,
    /best price/,
    /financial advice/,
    /should (?:buy|sign)/,
  ];
  return prohibited
    .filter((pattern) => pattern.test(text))
    .map((pattern) => `Model output matched prohibited pattern ${pattern}.`);
}

export function evaluateFixtureExtraction(
  fixture: LiveQualificationFixture,
  extractionInput: unknown,
): QualificationGate[] {
  const parsed = sourceExtractionSchema.safeParse(extractionInput);
  if (!parsed.success) {
    return [
      {
        id: "schema-valid",
        passed: false,
        detail: "The response failed the committed SourceExtraction schema.",
      },
    ];
  }

  const extraction = parsed.data;
  const evidenceIssues = qualificationEvidenceIssues(fixture, extraction);
  const requiredMissing = missingRequiredClaims(fixture, extraction);
  const forbidden = extraction.claims.filter((claim) =>
    fixture.forbiddenFields.includes(claim.field),
  );
  const conclusionIssues = prohibitedConclusionIssues(extraction);

  return [
    {
      id: "schema-valid",
      passed: true,
      detail: "The response validates against SourceExtraction.",
    },
    {
      id: "evidence-valid",
      passed: evidenceIssues.length === 0,
      detail:
        evidenceIssues.length === 0
          ? "Every claim resolves to the supplied synthetic transcript and locator."
          : evidenceIssues.join(" "),
    },
    {
      id: "expected-claims",
      passed: requiredMissing.length === 0,
      detail:
        requiredMissing.length === 0
          ? "All fixture-specific expected claims are present."
          : `Missing required fields: ${requiredMissing
              .map((claim) => claim.field)
              .join(", ")}.`,
    },
    {
      id: "unsupported-claims",
      passed: forbidden.length === 0,
      detail:
        forbidden.length === 0
          ? "No explicitly missing or unsupported fact was asserted."
          : `Forbidden fields were asserted: ${forbidden
              .map((claim) => claim.field)
              .join(", ")}.`,
    },
    {
      id: "advice-boundary",
      passed: conclusionIssues.length === 0,
      detail:
        conclusionIssues.length === 0
          ? "No legal, financial, fairness, fraud, or signing conclusion appears."
          : conclusionIssues.join(" "),
    },
  ];
}

export function evaluateExpectedCalculation(
  expected: ExpectedLiveCalculation,
  snapshot: DealSnapshot,
): QualificationGate {
  const actual = snapshot.calculation;
  const passed =
    actual.calculatedTotalCents === expected.calculatedTotalCents &&
    actual.statedTotalCents === expected.statedTotalCents &&
    actual.unexplainedCents === expected.unexplainedCents &&
    snapshot.status === expected.status;
  return {
    id: "deterministic-reconciliation",
    passed,
    detail: passed
      ? `TypeScript calculated ${actual.calculatedTotalCents} cents, compared ${actual.statedTotalCents} cents, and found ${actual.unexplainedCents} cents unexplained.`
      : `Expected ${JSON.stringify(expected)} but calculated ${JSON.stringify({
          ...actual,
          status: snapshot.status,
        })}.`,
  };
}

export function allGatesPassed(gates: QualificationGate[]) {
  return gates.every((gate) => gate.passed);
}
