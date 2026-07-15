import { z } from "zod";

import { parseCurrencyToCents } from "./currency";

export const SCHEMA_VERSION = "1.0.0";
export const PROMPT_VERSION = "offline-fixture-v1";

export const sourceKindSchema = z.enum(["pdf", "image", "text", "response"]);

export const sourceDocumentSchema = z
  .object({
    id: z.string().regex(/^source-[a-z0-9-]+$/),
    name: z.string().min(1).max(120),
    kind: sourceKindSchema,
    mimeType: z.string().min(1).max(100),
    locatorLabel: z.string().min(1).max(80),
    content: z.string().min(1).max(10_000),
    synthetic: z.boolean(),
  })
  .strict();

function validateClaimAmount(
  claim: {
    arithmeticRole: string;
    amountCents?: number;
    value: string | number | boolean;
  },
  context: z.RefinementCtx,
) {
  const arithmeticClaim = [
    "component_charge",
    "component_discount",
    "stated_total",
  ].includes(claim.arithmeticRole);

  if (arithmeticClaim && claim.amountCents === undefined) {
    context.addIssue({
      code: "custom",
      message: "Arithmetic claims require amountCents.",
      path: ["amountCents"],
    });
  }

  if (claim.amountCents !== undefined) {
    if (typeof claim.value !== "string") {
      context.addIssue({
        code: "custom",
        message: "Claims with amountCents require a currency-string value.",
        path: ["value"],
      });
      return;
    }

    try {
      const parsed = parseCurrencyToCents(claim.value);
      if (Math.abs(parsed) !== Math.abs(claim.amountCents)) {
        context.addIssue({
          code: "custom",
          message: "amountCents must match the normalized currency value.",
          path: ["amountCents"],
        });
      }
    } catch {
      context.addIssue({
        code: "custom",
        message: "Claims with amountCents require a parseable currency value.",
        path: ["value"],
      });
    }
  }
}

export const evidenceFieldSchema = z.enum([
  "vehicle_identity",
  "vehicle_reference",
  "buyer_identity",
  "selling_price",
  "price_basis",
  "dealer_fee",
  "dealer_product",
  "product_optionality",
  "tax",
  "government_charge",
  "incentive",
  "incentive_treatment",
  "incentive_eligibility",
  "stated_total",
  "monthly_payment",
  "due_at_signing",
  "finance_term",
  "down_payment",
  "apr",
  "cash_price_separation",
  "trade_separation",
  "trade_allowance",
  "trade_payoff",
  "service_contract",
]);

export const evidenceLocatorSchema = z
  .object({
    label: z.string().min(1).max(100),
    page: z.number().int().positive().optional(),
  })
  .strict();

export const evidenceClaimSchema = z
  .object({
    id: z.string().regex(/^claim-[a-z0-9-]+$/),
    sourceId: sourceDocumentSchema.shape.id,
    field: evidenceFieldSchema,
    label: z.string().min(1).max(100),
    value: z.union([z.string(), z.number(), z.boolean()]),
    amountCents: z.number().int().safe().optional(),
    polarity: z.enum(["charge", "discount", "neutral"]),
    arithmeticRole: z.enum([
      "component_charge",
      "component_discount",
      "included",
      "informational",
      "stated_total",
    ]),
    locator: evidenceLocatorSchema,
    excerpt: z.string().min(1).max(280),
    confidence: z.number().min(0).max(1),
    condition: z.string().min(1).max(280).optional(),
    unresolved: z.boolean(),
  })
  .strict()
  .superRefine(validateClaimAmount);

export const sourceExtractionSchema = z
  .object({
    sourceId: sourceDocumentSchema.shape.id,
    providerMode: z.enum(["mock", "live"]),
    model: z.string().min(1),
    promptVersion: z.string().min(1),
    schemaVersion: z.string().min(1),
    claims: z.array(evidenceClaimSchema).max(80),
    clarificationPoints: z.array(z.string().min(1).max(280)).max(12),
  })
  .strict()
  .superRefine((extraction, context) => {
    for (const [index, claim] of extraction.claims.entries()) {
      if (claim.sourceId !== extraction.sourceId) {
        context.addIssue({
          code: "custom",
          message: "Claim sourceId must match the extraction sourceId.",
          path: ["claims", index, "sourceId"],
        });
      }
    }
  });

export const evidenceLinkSchema = z
  .object({
    claimId: evidenceClaimSchema.shape.id,
    sourceId: sourceDocumentSchema.shape.id,
    locator: evidenceLocatorSchema,
    excerpt: z.string().min(1).max(280),
  })
  .strict();

export const findingCategorySchema = z.enum([
  "documented",
  "missing",
  "conditional",
  "unexplained",
  "changed",
]);

export const findingSchema = z
  .object({
    id: z.string().regex(/^finding-[a-z0-9-]+$/),
    category: findingCategorySchema,
    severity: z.enum(["info", "material", "critical"]),
    title: z.string().min(1).max(140),
    detail: z.string().min(1).max(600),
    evidence: z.array(evidenceLinkSchema),
    triggerEvidence: z.array(evidenceLinkSchema),
    missingReason: z.string().min(1).max(280).optional(),
    searchedSourceIds: z.array(sourceDocumentSchema.shape.id).optional(),
    amountCents: z.number().int().safe().optional(),
    unresolvedCondition: z.boolean(),
  })
  .strict()
  .superRefine((finding, context) => {
    if (finding.category === "missing") {
      if (finding.evidence.length !== 0) {
        context.addIssue({
          code: "custom",
          message:
            "Missing-information findings cannot claim positive evidence.",
          path: ["evidence"],
        });
      }
      if (!finding.missingReason) {
        context.addIssue({
          code: "custom",
          message: "Missing-information findings require a missingReason.",
          path: ["missingReason"],
        });
      }
      if (
        !finding.searchedSourceIds ||
        finding.searchedSourceIds.length === 0
      ) {
        context.addIssue({
          code: "custom",
          message:
            "Missing-information findings must identify the searched sources.",
          path: ["searchedSourceIds"],
        });
      }
    } else if (finding.evidence.length === 0) {
      context.addIssue({
        code: "custom",
        message: "Every non-missing finding must contain resolvable evidence.",
        path: ["evidence"],
      });
    }
  });

export const coverageAreaKeySchema = z.enum([
  "vehicle_identity",
  "selling_price",
  "dealer_fees_products",
  "government_charges",
  "incentives_conditions",
  "total_reconciliation",
  "financing_trade_cash",
]);

export const coverageAreaSchema = z
  .object({
    key: coverageAreaKeySchema,
    label: z.string().min(1),
    weight: z.number().int().positive(),
    awarded: z.number().int().nonnegative(),
    rationale: z.string().min(1).max(300),
    evidenceClaimIds: z.array(evidenceClaimSchema.shape.id),
  })
  .strict()
  .refine((area) => area.awarded <= area.weight, {
    message: "Coverage awarded cannot exceed its weight.",
    path: ["awarded"],
  });

export const calculationComponentSchema = z
  .object({
    claimId: evidenceClaimSchema.shape.id,
    label: z.string().min(1),
    amountCents: z.number().int().safe(),
    polarity: z.enum(["charge", "discount"]),
    signedAmountCents: z.number().int().safe(),
  })
  .strict();

export const dealStatusSchema = z.enum([
  "not_comparable_yet",
  "review_required",
  "comparable_as_documented",
]);

export const dealSnapshotSchema = z
  .object({
    id: z.string().regex(/^snapshot-[a-z0-9-]+$/),
    dealer: z.string().min(1),
    buyer: z.string().min(1),
    vehicle: z.string().min(1),
    reference: z.string().min(1),
    sourceIds: z.array(sourceDocumentSchema.shape.id).min(1).max(4),
    evidenceClaims: z.array(evidenceClaimSchema),
    calculation: z
      .object({
        components: z.array(calculationComponentSchema),
        calculatedTotalCents: z.number().int().safe(),
        statedTotalCents: z.number().int().safe().nullable(),
        unexplainedCents: z.number().int().safe().nullable(),
      })
      .strict(),
    coverage: z
      .object({
        score: z.number().int().min(0).max(100),
        areas: z.array(coverageAreaSchema).length(7),
      })
      .strict(),
    status: dealStatusSchema,
    statusReason: z.string().min(1).max(400),
    unresolvedConditionCount: z.number().int().nonnegative(),
    findings: z.array(findingSchema),
  })
  .strict()
  .superRefine((snapshot, context) => {
    const areaScore = snapshot.coverage.areas.reduce(
      (sum, area) => sum + area.awarded,
      0,
    );
    const totalWeight = snapshot.coverage.areas.reduce(
      (sum, area) => sum + area.weight,
      0,
    );

    if (totalWeight !== 100) {
      context.addIssue({
        code: "custom",
        message: "Evidence Coverage weights must total 100.",
        path: ["coverage", "areas"],
      });
    }
    if (areaScore !== snapshot.coverage.score) {
      context.addIssue({
        code: "custom",
        message: "Evidence Coverage score must equal the awarded area sum.",
        path: ["coverage", "score"],
      });
    }
  });

export const trailRevisionSchema = z
  .object({
    id: z.string().regex(/^revision-[a-z0-9-]+$/),
    previousSnapshotId: dealSnapshotSchema.shape.id,
    currentSnapshotId: dealSnapshotSchema.shape.id,
    addedSourceIds: z.array(sourceDocumentSchema.shape.id).min(1),
    resolvedFindingIds: z.array(findingSchema.shape.id),
    newFindingIds: z.array(findingSchema.shape.id),
    changedFindingIds: z.array(findingSchema.shape.id),
    stillUnresolvedFindingIds: z.array(findingSchema.shape.id),
  })
  .strict()
  .superRefine((revision, context) => {
    if (revision.previousSnapshotId === revision.currentSnapshotId) {
      context.addIssue({
        code: "custom",
        message: "A revision must compare two distinct snapshots.",
        path: ["currentSnapshotId"],
      });
    }

    const groups = [
      ["addedSourceIds", revision.addedSourceIds],
      ["resolvedFindingIds", revision.resolvedFindingIds],
      ["newFindingIds", revision.newFindingIds],
      ["changedFindingIds", revision.changedFindingIds],
      ["stillUnresolvedFindingIds", revision.stillUnresolvedFindingIds],
    ] as const;

    for (const [name, ids] of groups) {
      if (new Set(ids).size !== ids.length) {
        context.addIssue({
          code: "custom",
          message: `${name} must contain unique ids.`,
          path: [name],
        });
      }
    }

    const findingGroups = groups.slice(1);
    const seen = new Map<string, string>();
    for (const [name, ids] of findingGroups) {
      for (const id of ids) {
        const priorGroup = seen.get(id);
        if (priorGroup) {
          context.addIssue({
            code: "custom",
            message: `Finding ${id} appears in both ${priorGroup} and ${name}.`,
            path: [name],
          });
        } else {
          seen.set(id, name);
        }
      }
    }
  });

export const clarificationDraftSchema = z
  .object({
    id: z.string().regex(/^draft-[a-z0-9-]+$/),
    relatedFindingIds: z.array(findingSchema.shape.id).min(1),
    message: z.string().min(1).max(2_000),
    generatedBy: z.literal("deterministic"),
    deliveryState: z.literal("not_sent"),
  })
  .strict();

export type SourceDocument = z.infer<typeof sourceDocumentSchema>;
export type EvidenceClaim = z.infer<typeof evidenceClaimSchema>;
export type SourceExtraction = z.infer<typeof sourceExtractionSchema>;
export type EvidenceLink = z.infer<typeof evidenceLinkSchema>;
export type Finding = z.infer<typeof findingSchema>;
export type CoverageArea = z.infer<typeof coverageAreaSchema>;
export type DealSnapshot = z.infer<typeof dealSnapshotSchema>;
export type TrailRevision = z.infer<typeof trailRevisionSchema>;
export type ClarificationDraft = z.infer<typeof clarificationDraftSchema>;
