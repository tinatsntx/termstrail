# TermsTrail

**Follow every number to its source.**

TermsTrail is an evidence-linked vehicle quote verification product for OpenAI
Build Week. It turns fragmented synthetic advertisements, messages, worksheets,
quotes, and later responses into one trail of what is documented, missing,
conditional, unexplained, or changed.

The governing principle is: **AI interprets. Code calculates. The buyer
decides.**

## Current build status

The no-login product and measured offline evaluation are runnable. One click
opens the fictional Ridgeway Motors case, where committed mock extractions feed
schema validation and deterministic TypeScript. The result is derived—not
display-only:

```text
REVIEW REQUIRED
82% evidence coverage
$2,220 unexplained
3 unresolved conditions
```

Select any material finding to open its exact source locator and excerpt.
Missing-information findings distinguish a related triggering claim from
positive evidence for the absent term. The app also assembles a copyable
clarification request that is never sent automatically.

Add the fixed fictional dealer response to complete the evidence loop. The app
preserves the earlier trail, adds only the new source, and derives:

```text
REVIEW REQUIRED
93% evidence coverage
$0 unexplained
2 unresolved conditions
```

The revision separates resolved, new, changed, and still-unresolved findings. It
documents the
$2,220 as a service contract without presenting it as acceptable,
records the $599-to-$629
payment change, and asks only for the APR and service-contract optionality that
remain absent.

The Evaluation drawer presents the committed twenty-fixture results, target
comparisons, limitations, and the deliberately visible `mock-misses-apr`
failure. Measured offline results include 100% structured validity and
arithmetic correctness, 99.7% critical-field accuracy, 97.44% finding precision,
100% finding recall, and 100% source and clarification linkage. These synthetic
mock-provider scores do not claim live-model or OCR accuracy. The drawer also
offers runnable offline malformed-file and provider-refusal states; both are
verified without calling the live route.

Mission evidence and remaining work are tracked in
[`docs/BUILD_STATUS.md`](docs/BUILD_STATUS.md), with methodology and exact
counts in [`docs/EVALUATION.md`](docs/EVALUATION.md).

The bounded GPT-5.6 integration is also implemented behind an explicit local
opt-in. It accepts synthetic pasted text, PDF, JPEG, and PNG input through a
guarded server route, uses strict Structured Outputs, caches unchanged content
for the active session, coalesces simultaneous identical requests, atomically
reserves whole-batch worst-case call and spend capacity, and fails closed on
partial, unverifiable, or unlogged output. The original bounded three-request
synthetic qualification accepted the corrected hero and then stopped on a
sparse-message cent-normalization miss. A separately authorized one-fixture v3
correction request later passed every gate; the broader live suite was not
resumed. The secret-free records are described in
[`docs/LIVE_AI_QUALIFICATION.md`](docs/LIVE_AI_QUALIFICATION.md).

The private `/synthetic-lab` completes the guarded intake workflow for fictional
material: it accepts one to four mixed pasted-text, PDF, JPEG/PNG, and
later-response sources; requires exact synthetic-only confirmation; derives the
source count on the server; validates the whole batch before atomically
admitting its unique cache misses; and returns the same evidence-linked
snapshot, never-sent clarification, and revision structures. The lab remains
behind the disabled-by-default live boundary and is tested with an intercepted
route, so no provider call occurs during page load, CI, or the browser journey.

## Product gallery

![Initial TermsTrail evidence trail](public/submission/02-initial-trail.png)

![TermsTrail revision after the fictional dealer response](public/submission/04-revised-trail.png)

![TermsTrail measured evaluation drawer](public/submission/05-evaluation.png)

All seven production-build screenshots, captions, dimensions, and alt text are
listed in [`docs/ASSET_MANIFEST.md`](docs/ASSET_MANIFEST.md).

## Local setup

Requirements: Node.js 24.12.0 and npm 11.6.2.

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`. No account or API key is required. Live AI is
disabled by default.

Choose **Open the Ridgeway sample** to run the canonical evidence trail.

## Offline quality gate

```bash
npm run ci
```

This runs formatting, linting, strict TypeScript checks, unit tests, freshness
checks for the committed evaluation, gallery, and private narrated demo, a
production build, and the critical Chromium workflow—including critical/serious
Axe checks—without an OpenAI key or paid model call. Install the local browser
runtime once with `npx playwright install chromium` if needed.

Run or inspect the deterministic evaluation independently:

```bash
npm run eval
npm run eval:check
```

Refresh and validate the production-build gallery:

```bash
npm run capture:submission
npm run submission:check
```

Regenerate and validate the private narrated synthetic demo on Windows (the
offline base capture uses local SAPI narration and a full FFmpeg build):

```bash
npm run capture:video
npm run voice:reapply -- --from-saved-response
npm run video:check
```

The committed 2:58 release-candidate video replaces that base narration with an
**AI-generated OpenAI `marin` voice**. It used one separately authorized Speech
API request; retries were disabled, CI never calls it, and the adjacent Site
copy must retain the AI-voice disclosure. The Speech response did not include
exact billable usage, so the manifest records the $0.15 authorization gate—not
an exact charge or provider-enforced ceiling.

`voice:reapply` contains no OpenAI client. It hash-checks the saved local WAV
against the committed Speech request contract and can remux that already-paid
narration onto a fresh offline capture with **0 additional API requests**.

## Optional live integration

Live extraction is not needed for the demonstration and remains off by default.
For a separately authorized synthetic smoke case, copy `.env.example` to a local
`.env.local`, set `TERMS_TRAIL_LIVE_AI=1`, supply a local key, retain a strict
call or spend cap, and use `/synthetic-lab` or submit strict multipart data to
`POST /api/live-trail`. The single-source `POST /api/live-extract` route remains
available for bounded adapter checks. Both routes reject real, unsupported,
oversized, or over-page-limit material before transport and stream-enforce the
request cap even when a size header is missing or forged. They are unavailable
in CI even if a secret is accidentally present.

The committed PDF and image qualification fixtures can be reproduced with the
small, pinned Python toolchain in `requirements-live-fixtures.txt`:

```bash
python -m pip install -r requirements-live-fixtures.txt
npm run live:fixtures
```

Fixture regeneration is local-only and makes no API calls.

## Architecture

```mermaid
flowchart LR
  SOURCE["Synthetic source"] --> PROVIDER{"Extraction provider"}
  PROVIDER -->|"offline demo and CI"| MOCK["Committed mock output"]
  PROVIDER -->|"explicit opt-in only"| CACHE["Source-hash cache"]
  CACHE --> LIVE["GPT-5.6 Responses API"]
  MOCK --> SCHEMA["Strict schemas"]
  LIVE --> SCHEMA
  SCHEMA --> EVIDENCE["Evidence-reference validation"]
  EVIDENCE --> MATH["Integer-cent reconciliation"]
  MATH --> COVERAGE["Evidence Coverage and hard gates"]
  COVERAGE --> FINDINGS["Evidence-linked findings"]
  FINDINGS --> DRAFT["Never-sent clarification"]
  FINDINGS --> REVISION["Response revision diff"]
```

The interpretation boundary can describe a source; it cannot decide the
arithmetic, status, or buyer action. Deterministic TypeScript owns currency,
coverage, hard gates, evidence validation, revision comparison, and final draft
assembly. The detailed trust and runtime diagram is in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Codex and GPT-5.6

Codex is the primary engineering environment used to create the standalone
repository, implement and review each user workflow, run deterministic checks,
correct CI-specific failures, and prepare the private release candidate. No
GitHub Code Review was triggered.

GPT-5.6 is integrated only as an optional source interpreter through the
Responses API and strict Structured Outputs. It is not used for arithmetic,
Evidence Coverage, status, synthetic copy, or CI. The judge demonstration and
twenty-case reported evaluation remain fully offline. A separate protected
synthetic qualification used **3** live calls: the corrected hero passed, the
next representative case exposed a monetary normalization miss, and the original
suite stopped. One later, separately authorized correction request reran only
that failed fixture under prompt/schema v3; it passed all six gates for
**$0.01952000** estimated cost. The broader live suite was not resumed.

Video narration used one additional, separately authorized OpenAI Speech request
with the pinned `gpt-4o-mini-tts-2025-12-15` snapshot and `marin` voice. That
request did not run the product extractor. Project totals are now four GPT
requests plus one Speech request; no further provider request is authorized.

The test suite covers the required structured types, currency parsing, discount
signs, itemized sums, exact initial and revised results, twenty-fixture measured
evaluation, source-reference resolution, missing-evidence semantics, immutable
prior evidence, revision bucketing, provider-call reuse and concurrency,
live-path failure behavior, bounded multipart parsing, mixed-source intake,
historical request-provenance reconstruction, runnable offline failure states,
accessibility, loading state, and both complete browser workflows. The
Evaluation drawer also traps keyboard focus while open, closes with Escape, and
returns focus to its trigger.

## Submission materials

- [Devpost-ready story and submission fields](docs/SUBMISSION_PACKAGE.md)
- [ChatGPT Site explainer content](docs/CHATGPT_SITE_CONTENT.md)
- [Three-minute narrated script and capture checklist](docs/VIDEO_SCRIPT.md)
- [Private demo with disclosed AI-generated narration](public/submission/termstrail-demo-draft.mp4)
- [Measured evaluation report](docs/EVALUATION.md)
- [Verified gallery manifest](docs/ASSET_MANIFEST.md)
- [Release and protected-action checklist](docs/SUBMISSION_CHECKLIST.md)
- [Exact secret-free GPT v2 request contract](evals/live/provenance/qualification-v2-request-contract.json)
- [Exact GPT v3 correction request contract](evals/live/provenance/qualification-v3-correction-request-contract.json)
- [Sanitized passed GPT v3 correction result](evals/live/v3-correction-result.json)
- [Exact secret-free OpenAI Speech request contract](evals/live/provenance/openai-voice-request-contract.json)

The app, assets, and copy are prepared privately. Public deployment, repository
visibility changes, ChatGPT Site publication, video upload, any further provider
request, and the primary Codex `/feedback` ID remain explicit protected gates.

## Repository boundaries

- All public demonstration data is fictional and synthetic.
- Files are processed only in the active browser/session prototype; there is no
  user account or database.
- TermsTrail never sends a dealer message or makes a purchase, legal, lending,
  tax, fairness, or contract-safety determination.
- Live GPT-5.6 extraction is an explicit opt-in and is never used by CI.
- This is a new standalone project. No OTDZEN source, prompts, routes, schemas,
  components, data, or integrations are copied here.

See [`vision.md`](vision.md),
[`docs/PROJECT_CONTRACT.md`](docs/PROJECT_CONTRACT.md), and
[`docs/PROVENANCE.md`](docs/PROVENANCE.md) for the full contract.
