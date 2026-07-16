import { z } from "zod";

import {
  sourceExtractionSchema,
  type SourceExtraction,
} from "../domain/schema";
import {
  evaluateFixtureExtraction,
  type LiveQualificationFixture,
  type QualificationGate,
} from "./live-qualification";

export const LIVE_CORRECTION_ID =
  "termstrail-gpt-5-6-v3-vague-payment-correction-check";
export const LIVE_CORRECTION_MAX_API_REQUESTS = 1;
export const LIVE_CORRECTION_MAX_USD = 0.1;
export const LIVE_CORRECTION_MAX_OUTPUT_TOKENS = 512;
export const LIVE_CORRECTION_PURPOSE =
  "live-v3-correction-vague-payment-message";

const usageSchema = z
  .object({
    inputTokens: z.number().int().nonnegative(),
    cachedInputTokens: z.number().int().nonnegative(),
    cacheWriteTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    reasoningTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
  })
  .strict();

const gateSchema = z
  .object({
    id: z.string().min(1),
    passed: z.boolean(),
    detail: z.string().min(1),
  })
  .strict();

const failureSchema = z
  .object({
    code: z.string().min(1),
    message: z.string().min(1),
  })
  .strict();

export const liveCorrectionResultSchema = z
  .object({
    recordVersion: z.literal("1"),
    correctionId: z.literal(LIVE_CORRECTION_ID),
    status: z.enum(["passed", "failed"]),
    startedAtUtc: z.string().datetime(),
    completedAtUtc: z.string().datetime(),
    baseSummarySha256: z.string().regex(/^[a-f0-9]{64}$/),
    sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
    requestContractSha256: z.string().regex(/^[a-f0-9]{64}$/),
    requestBuilderOrderSha256: z.string().regex(/^[a-f0-9]{64}$/),
    requestCanonicalSha256: z.string().regex(/^[a-f0-9]{64}$/),
    codeFingerprintSha256: z.string().regex(/^[a-f0-9]{64}$/),
    lockSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    runLogEvidenceSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    requestedModel: z.literal("gpt-5.6"),
    returnedModel: z
      .string()
      .regex(/^gpt-5\.6(?:$|-)/)
      .optional(),
    promptVersion: z.literal("vehicle-quote-evidence-v3"),
    liveSchemaVersion: z.literal("vehicle-quote-evidence-schema-v3"),
    constraints: z
      .object({
        maximumApiRequests: z.literal(LIVE_CORRECTION_MAX_API_REQUESTS),
        maximumUsd: z.literal(LIVE_CORRECTION_MAX_USD),
        maxOutputTokens: z.literal(LIVE_CORRECTION_MAX_OUTPUT_TOKENS),
        store: z.literal(false),
        reasoningEffort: z.literal("low"),
        retries: z.literal(0),
        tools: z.literal(0),
        syntheticOnly: z.literal(true),
        reviewedContractSha256Pinned: z.literal(true),
      })
      .strict(),
    routeInvocations: z.literal(1),
    apiRequests: z.number().int().min(0).max(1),
    liveCallMade: z.boolean(),
    cacheHit: z.boolean(),
    usage: usageSchema.optional(),
    estimatedCostUsd: z
      .number()
      .nonnegative()
      .max(LIVE_CORRECTION_MAX_USD)
      .optional(),
    gates: z.array(gateSchema),
    extraction: sourceExtractionSchema.optional(),
    failure: failureSchema.optional(),
  })
  .strict()
  .superRefine((result, context) => {
    if (result.status === "passed") {
      const complete =
        result.returnedModel !== undefined &&
        result.usage !== undefined &&
        result.estimatedCostUsd !== undefined &&
        result.extraction !== undefined &&
        result.lockSha256 !== undefined &&
        result.runLogEvidenceSha256 !== undefined &&
        result.apiRequests === 1 &&
        result.liveCallMade &&
        !result.cacheHit &&
        result.gates.length > 0 &&
        result.gates.every((gate) => gate.passed) &&
        result.failure === undefined;
      if (!complete) {
        context.addIssue({
          code: "custom",
          message:
            "A passed correction result needs one uncached live call, complete usage, extraction, and passing gates.",
        });
      }
    } else if (result.failure === undefined) {
      context.addIssue({
        code: "custom",
        message: "A failed correction result needs a sanitized failure.",
      });
    }
  });

export type LiveCorrectionResult = z.infer<typeof liveCorrectionResultSchema>;

export function evaluateVaguePaymentCorrection(
  fixture: LiveQualificationFixture,
  extractionInput: unknown,
): QualificationGate[] {
  const gates = evaluateFixtureExtraction(fixture, extractionInput);
  const parsed = sourceExtractionSchema.safeParse(extractionInput);
  const normalized = parsed.success
    ? [
        ["monthly_payment", 62_500],
        ["down_payment", 200_000],
      ].every(([field, amountCents]) =>
        parsed.data.claims.some(
          (claim) =>
            claim.field === field &&
            claim.amountCents === amountCents &&
            Boolean(claim.condition?.trim()),
        ),
      )
    : false;

  return [
    ...gates,
    {
      id: "v3-monetary-normalization",
      passed: normalized,
      detail: normalized
        ? "The supported monthly payment and down payment both include exact integer-cent values and retain their condition."
        : "The monthly payment or down payment is missing its exact integer-cent value or source condition.",
    },
  ];
}

export function allCorrectionGatesPassed(gates: QualificationGate[]) {
  return gates.length > 0 && gates.every((gate) => gate.passed);
}

export function sanitizeCorrectionExtraction(extraction: SourceExtraction) {
  return sourceExtractionSchema.parse(extraction);
}
