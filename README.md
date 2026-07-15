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
for the active session, coalesces simultaneous identical requests, reserves
worst-case spend across different concurrent requests, and fails closed on
partial, unverifiable, or unlogged output. No live call has been made; the
separately authorized synthetic smoke remains pending.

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

Regenerate and validate the private narrated synthetic demo on Windows (local
SAPI narration and a full FFmpeg build are required):

```bash
npm run capture:video
npm run video:check
```

## Optional live integration

Live extraction is not needed for the demonstration and remains off by default.
For a separately authorized synthetic smoke case, copy `.env.example` to a local
`.env.local`, set `TERMS_TRAIL_LIVE_AI=1`, supply a local key, retain a strict
call or spend cap, and submit multipart data to `POST /api/live-extract`. The
route rejects real, unsupported, oversized, or over-page-limit material before
transport. It is unavailable in CI even if a secret is accidentally present.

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
reported evaluation remain fully offline; live calls made to date: **0**.

The test suite covers the required structured types, currency parsing, discount
signs, itemized sums, exact initial and revised results, twenty-fixture measured
evaluation, source-reference resolution, missing-evidence semantics, immutable
prior evidence, revision bucketing, provider-call reuse and concurrency,
live-path failure behavior, runnable offline failure states, accessibility,
loading state, and the complete browser workflow. The Evaluation drawer also
traps keyboard focus while open, closes with Escape, and returns focus to its
trigger.

## Submission materials

- [Devpost-ready story and submission fields](docs/SUBMISSION_PACKAGE.md)
- [ChatGPT Site explainer content](docs/CHATGPT_SITE_CONTENT.md)
- [Three-minute narrated script and capture checklist](docs/VIDEO_SCRIPT.md)
- [Source-fresh private narrated demo](public/submission/termstrail-demo-draft.mp4)
- [Measured evaluation report](docs/EVALUATION.md)
- [Verified gallery manifest](docs/ASSET_MANIFEST.md)
- [Release and protected-action checklist](docs/SUBMISSION_CHECKLIST.md)

The app, assets, and copy are prepared privately. Public deployment, repository
visibility changes, ChatGPT Site publication, video upload, an authorized live
smoke, and the primary Codex `/feedback` ID remain explicit protected gates.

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
