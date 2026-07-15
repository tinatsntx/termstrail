# AI boundary

**AI interprets. Code calculates. The buyer decides.**

## Default mock mode

Mock mode uses committed, schema-valid extraction fixtures. It requires no key,
powers the synthetic demo, and is the only provider used in automated tests and
CI.

The committed V1 data contract validates `SourceExtraction`, `EvidenceClaim`,
`DealSnapshot`, `Finding`, `TrailRevision`, and `ClarificationDraft`.
Missing-information findings cannot carry positive evidence; they instead record
the sources searched and any related triggering claim.

## Explicit live mode

Live GPT-5.6 extraction is available only when `TERMS_TRAIL_LIVE_AI=1`, an API
key is present, and the request is within configured source and call limits. It
uses Structured Outputs and returns claims—not arithmetic conclusions. Any
unavailable key, invalid response, unsupported file, limit violation, or
provider error fails closed with a visible retry/offline state.

Every authorized live extraction is cached by SHA-256 source content, model
identifier, prompt version, and schema version. Adding a later source does not
reprocess unchanged earlier sources.

## Deterministic responsibilities

TypeScript owns currency normalization, sums, discount signs,
stated-versus-calculated differences, Evidence Coverage, hard-gate statuses,
evidence-reference validation, revision comparison, and final clarification
formatting. Model-generated arithmetic is never trusted where code can calculate
it.
