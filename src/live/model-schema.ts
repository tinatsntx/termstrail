import { z } from "zod";

import {
  evidenceFieldSchema,
  evidenceLocatorSchema,
  SCHEMA_VERSION,
  sourceExtractionSchema,
  type SourceExtraction,
} from "../domain/schema";

export const LIVE_PROMPT_VERSION = "vehicle-quote-evidence-v1";

const liveModelClaimSchema = z
  .object({
    field: evidenceFieldSchema,
    label: z.string().min(1).max(100),
    value: z.union([z.string().min(1).max(280), z.number(), z.boolean()]),
    amountCents: z.number().int().safe().nullable(),
    polarity: z.enum(["charge", "discount", "neutral"]),
    arithmeticRole: z.enum([
      "component_charge",
      "component_discount",
      "included",
      "informational",
      "stated_total",
    ]),
    locator: z
      .object({
        label: evidenceLocatorSchema.shape.label,
        page: z.number().int().positive().nullable(),
      })
      .strict(),
    excerpt: z.string().min(1).max(280),
    confidence: z.number().min(0).max(1),
    condition: z.string().min(1).max(280).nullable(),
    unresolved: z.boolean(),
  })
  .strict();

export const liveModelExtractionSchema = z
  .object({
    claims: z.array(liveModelClaimSchema).max(80),
    clarificationPoints: z.array(z.string().min(1).max(280)).max(12),
  })
  .strict();

export type LiveModelExtraction = z.infer<typeof liveModelExtractionSchema>;

const generatedSchema = z.toJSONSchema(liveModelExtractionSchema, {
  target: "draft-7",
});

const { $schema: _schemaDialect, ...strictSchema } = generatedSchema;
void _schemaDialect;

export const LIVE_MODEL_EXTRACTION_JSON_SCHEMA: Record<string, unknown> =
  strictSchema;

function claimId(sourceId: string, index: number) {
  const sourceStem = sourceId.replace(/^source-/, "");
  return `claim-${sourceStem}-live-${String(index + 1).padStart(2, "0")}`;
}

export function materializeLiveExtraction(
  payload: LiveModelExtraction,
  sourceId: string,
  returnedModel: string,
): SourceExtraction {
  const parsedPayload = liveModelExtractionSchema.parse(payload);

  return sourceExtractionSchema.parse({
    sourceId,
    providerMode: "live",
    model: returnedModel,
    promptVersion: LIVE_PROMPT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    claims: parsedPayload.claims.map((claim, index) => ({
      id: claimId(sourceId, index),
      sourceId,
      field: claim.field,
      label: claim.label,
      value: claim.value,
      amountCents: claim.amountCents ?? undefined,
      polarity: claim.polarity,
      arithmeticRole: claim.arithmeticRole,
      locator: {
        label: claim.locator.label,
        page: claim.locator.page ?? undefined,
      },
      excerpt: claim.excerpt,
      confidence: claim.confidence,
      condition: claim.condition ?? undefined,
      unresolved: claim.unresolved,
    })),
    clarificationPoints: parsedPayload.clarificationPoints,
  });
}
