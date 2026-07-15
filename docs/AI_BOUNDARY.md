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
uses the Responses API with strict Structured Outputs, response storage
disabled, SDK retries disabled, and no tools. It returns claims—not arithmetic
conclusions. Any unavailable key, invalid response, refusal, incomplete
response, unsupported file, limit violation, bad evidence reference, cache
error, run-log error, or provider error fails closed. Partial output is never
accepted as an analysis.

Every authorized live extraction is cached in the active server session by
SHA-256 source bytes (or normalized text), requested model, prompt version, and
schema version. The cache holds a source-neutral structured payload so identical
content can be safely materialized under a new source ID. It never stores source
bytes. A normal interface refresh or later-source addition therefore does not
reprocess unchanged content while the session remains active. The cache is not a
persistent database and resets with the server process.

Simultaneous identical cache misses share one in-flight provider request. A
different concurrent request reserves its conservative worst-case cost before
transport, so parallel work cannot race past the configured spend cap. A result
is reusable only after both the structured payload and its successful terminal
run-log entry are secured; if logging fails after transport, that cache key is
poisoned for the process and the request fails closed instead of silently
reusing an unaudited result.

Each actual live attempt writes start and terminal metadata to the ignored local
`.termstrail/live-runs.jsonl` file. The log contains hashes, versions, purpose,
outcome, response ID, and reported usage—never a key, source bytes, excerpts, or
raw provider output.

## Prototype intake limits

- Four sources per trail.
- Pasted text: 10,000 normalized characters.
- PDF: 8 MiB and 10 pages, counted with a PDF parser before transport.
- JPEG or PNG: 5 MiB with MIME and file-signature validation.
- Synthetic material only in this private build.

The guarded Node route is `POST /api/live-extract` with multipart form data. It
stays unavailable unless the explicit local flag and key are present, and it is
hard-disabled whenever CI is detected.

The judge-facing Evaluation drawer exposes malformed-file and provider-refusal
states through an offline simulator. These are product behavior demonstrations,
not calls to the guarded route; the browser journey asserts zero requests to
`/api/live-extract`.

## Deterministic responsibilities

TypeScript owns currency normalization, sums, discount signs,
stated-versus-calculated differences, Evidence Coverage, hard-gate statuses,
evidence-reference validation, revision comparison, and final clarification
formatting. Model-generated arithmetic is never trusted where code can calculate
it.
