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
SHA-256 source bytes (or normalized text), every source detail that changes the
request (name, kind, MIME type, and locator label), requested model, output cap,
prompt version, and schema version. The cache holds a source-neutral structured
payload, so the exact same request can be safely materialized under a new local
source ID. It never stores source bytes. A normal interface refresh or
later-source addition therefore does not reprocess an unchanged exact request
while the session remains active. The cache is not a persistent database and
resets with the server process.

Live batches enter one provider admission queue. After all sources validate, the
provider classifies cache hits and duplicate identities, then atomically
reserves the call count and summed conservative cost of every unique miss before
starting transport. Admitted batches execute in order, identical concurrent
requests reuse the first result, and a failed source cancels every reservation
that has not started. This prevents concurrent batches from racing into partial
paid failures. A result is reusable only after both the structured payload and
its successful terminal run-log entry are secured; if logging fails after
transport, that cache key is poisoned for the process and the request fails
closed instead of silently reusing an unaudited result.

Each actual live attempt writes start and terminal metadata to the ignored local
`.termstrail/live-runs.jsonl` file. The log contains hashes, versions, purpose,
outcome, response ID, and reported usage—never a key, source bytes, excerpts, or
raw provider output.

## Prototype intake limits

- One to four sources per trail, derived from the strict server-side manifest
  rather than trusted from a caller-supplied count.
- Pasted text: 10,000 normalized characters.
- PDF: 8 MiB and 10 pages, counted with a PDF parser before transport.
- JPEG or PNG: 5 MiB with MIME and file-signature validation.
- Synthetic material only in this private build.

The private `/synthetic-lab` workflow accepts mixed fictional sources only after
a checkbox and exact `I_CONFIRM_SYNTHETIC_ONLY` confirmation. Its guarded batch
route is `POST /api/live-trail`; it preflights every source before the first
provider call, submits the complete bundle for atomic provider admission, allows
at most one later response in the final position, and projects validated
extractions into a deterministic snapshot, unsent clarification draft, and
optional revision. The lower-level single-source route remains
`POST /api/live-extract`.

Both Node routes require multipart form data, enforce the request cap while
reading the body even when `Content-Length` is absent or forged, stay
unavailable unless the explicit local flag and key are present, and are
hard-disabled whenever CI is detected. The synthetic lab is exercised in browser
tests with the route intercepted, so no provider call is made.

The judge-facing Evaluation drawer exposes malformed-file and provider-refusal
states through an offline simulator. These are product behavior demonstrations,
not calls to the guarded route; the browser journeys assert zero requests to
either live route.

The private demo's AI-generated OpenAI `marin` narration is a submission asset,
not a source interpreter. It used one separately authorized Speech request, does
not run in CI or through `/api/live-extract`, and must remain visibly disclosed
anywhere the video is presented.

The exact secret-free GPT v2, GPT v3 correction, and Speech request contracts
are committed under `evals/live/provenance/`. Tests reconstruct the v2 source
fingerprint, both v2 request bodies, the v3 request body and pinned code
fingerprint, the Speech input, and their stable canonical hashes without a
provider call. Historical source-document/script hashes are labeled as anchors;
the repository does not claim to contain those complete historical byte streams
or raw provider responses.

The reviewed v3 contract SHA-256
`0ca3cbbe522f03f0af39d7b013a132d5adb68ea754b102e93df414d004e42570` was exercised
exactly once. The request used `store: false`, no tools, no retries, a 512-token
output ceiling, and a
$0.10 local process cap; it returned
`gpt-5.6-sol`, cost an estimated $0.01952000,
and passed all six schema/evidence/advice/normalization gates. The sanitized
result is `evals/live/v3-correction-result.json`. The original broader suite
remains stopped, the one-time local lock prevents reuse, and no further provider
request is authorized.

## Deterministic responsibilities

TypeScript owns currency normalization, sums, discount signs,
stated-versus-calculated differences, Evidence Coverage, hard-gate statuses,
evidence-reference validation, revision comparison, and final clarification
formatting. Model-generated arithmetic is never trusted where code can calculate
it.
