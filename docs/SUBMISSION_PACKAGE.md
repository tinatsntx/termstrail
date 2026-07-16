# Submission package

Status: private package complete; public URLs remain protected placeholders.

## Submission fields

- **Project name:** TermsTrail
- **Tagline:** Follow every number to its source.
- **Category:** Apps for Your Life
- **One-line description:** TermsTrail turns fragmented vehicle quotes into an
  evidence-linked trail of what is documented, missing, conditional,
  unexplained, or changed.
- **Public app:** `PENDING_PUBLIC_APP_URL`
- **Public repository:** `PENDING_PUBLIC_REPOSITORY_URL`
- **ChatGPT Site:** `PENDING_CHATGPT_SITE_URL`
- **Demo video:** `PENDING_VIDEO_URL`
- **Devpost project:** `PENDING_DEVPOST_URL`
- **Primary Codex feedback session:** `PENDING_CODEX_FEEDBACK_SESSION_ID`

## Devpost-ready story

### Inspiration

A major purchase rarely arrives as one complete set of terms. A buyer may see an
advertised price, receive a partial message, get a worksheet with fees, and
later hear an explanation that changes the payment. The hard part is not merely
reading each document—it is preserving a trustworthy trail across them.

TermsTrail starts with vehicle quotes because the consequences of a missing APR,
conditional incentive, unexplained add-on, or changed payment are immediately
understandable. The broader idea is simple: before committing to an important
purchase, every person should be able to follow each material number back to its
source.

### What it does

TermsTrail opens a complete fictional sample without a login, upload, API key,
or live model call. It normalizes source claims, recalculates the supported
out-the-door total, assigns deterministic Evidence Coverage, and labels findings
as documented, missing, conditional, unexplained, or changed.

The initial Ridgeway Motors case derives an 82% coverage score, a $2,220
unexplained amount, and three unresolved conditions. Every positive finding is
linked to an exact source excerpt. Missing information is represented honestly:
the app shows the claim that triggered the check without pretending that the
absent term has evidence.

The buyer can copy a precise clarification request, but TermsTrail never sends
it. Adding a fixed fictional dealer response completes the loop. The app
preserves earlier evidence, explains the
$2,220 as a service contract without
endorsing it, records a $599-to-$629 payment change, and separates resolved,
new, changed, and still-unresolved findings. The revised trail reaches 93%
coverage and $0
unexplained while retaining Review required because APR and service-contract
optionality are still absent.

### How we built it

TermsTrail is a single Next.js and TypeScript application. Strict Zod schemas
define sources, evidence claims, findings, snapshots, revisions, and
clarification drafts. Integer-cent TypeScript owns all arithmetic, weighted
coverage, hard gates, reference validation, and revision comparison.

A separate private synthetic intake lab accepts one to four mixed fictional
text, response, PDF, JPEG, or PNG sources. The server derives the actual source
count, requires exact synthetic-only confirmation, rejects duplicate
declarations, stream-bounds multipart bodies, validates the complete batch, and
atomically admits every unique cache miss before projecting validated
extractions into the same deterministic trail. The public-facing one-click
sample remains offline and needs no upload or key.

A provider interface separates interpretation from verification. The public
sample and twenty-fixture evaluation use committed mock extractions. The bounded
live adapter uses the OpenAI Responses API and GPT-5.6 Structured Outputs for
synthetic text, PDF, JPEG, and PNG input only after explicit local opt-in. It
enforces file/page limits, source-reference validation, a source-hash session
cache, zero retries, an output ceiling, and call/spend caps. CI hard-disables
live AI and receives no API key.

Secret-free request contracts preserve the exact GPT v2 instructions/schema, the
narrow GPT v3 correction request, and the exact OpenAI Speech narration payload.
Tests reconstruct the recorded v2 request bodies, the reviewed v3 request/code
fingerprint, and the one-call voice input without contacting a provider.

A protected three-request synthetic qualification returned `gpt-5.6-sol`. The
corrected multimodal hero passed every schema, evidence, deterministic
arithmetic, missing-fact, and advice-boundary gate. The next sparse dealer
message exposed a cent-normalization miss, so the runner stopped before the
remaining cases. TermsTrail preserves the passed hero as a clearly labeled
recorded result and discloses the incomplete suite instead of presenting it as a
full live evaluation.

One later, separately authorized request reran only that failed fixture under
prompt/schema v3. It returned `gpt-5.6-sol`, passed all six narrow correction
gates, and cost an estimated $0.01952000. The broader live suite was not
resumed, and no further provider request is authorized.

Vitest covers the deterministic and provider boundaries. Playwright exercises
the complete initial-to-response workflow, verifies zero live-route requests,
and runs Axe checks for critical or serious accessibility issues. Codex was used
as the primary engineering environment for implementation, focused reviews,
test-driven corrections, private GitHub setup, and guarded release verification.

### Challenges

The hardest design decision was keeping missing information distinct from
evidence. A missing APR cannot point to invented APR evidence; it must explain
which supplied payment claim triggered the requirement and which sources were
searched. Another challenge was allowing a later response to explain a dollar
amount without silently turning that amount into an endorsement. The revision
model preserves that distinction.

Evaluation also had to remain honest. Instead of reporting targets as results,
TermsTrail commits separate source ground truth and mock outputs for twenty
fictional fixtures. One fixture intentionally omits a source-stated APR from its
mock extraction, making the downstream failure visible in the measured scores.

### Accomplishments

- A coherent no-login product loop with exact, source-linked evidence.
- Deterministic $32,490 versus $34,710 reconciliation and the required $2,220
  initial gap.
- A later response that reaches $0 unexplained while preserving unresolved
  conditions and revision history.
- Twenty measured synthetic fixtures meeting every stated offline target, with
  one known failure published.
- A bounded, cached, fail-closed GPT-5.6 integration that cannot run in CI.
- A source-linked recorded hero plus a narrowly verified v3 normalization
  correction, with the incomplete broader live scope disclosed.
- A guarded mixed-source synthetic intake workflow with server-derived limits
  and end-to-end browser proof.
- Reproducible local and private GitHub CI gates that make 0 paid calls.

### What we learned

Evidence provenance is a product behavior, not a footnote. Users need to see why
a question exists, where a number came from, and whether a later explanation
resolved a gap or merely named it. Deterministic code makes those distinctions
repeatable; an interpretation model should never be asked to certify its own
arithmetic.

### What's next

The private release steps are final source-fresh asset verification, clean-room
CI proof, and companion Site synchronization. Public deployment, logged-out
public verification, ChatGPT Site publication, video upload, repository
visibility, Devpost changes, and feedback submission remain separately protected
actions. After Build Week, the same evidence-trail model could be tested on
other high-stakes purchases with fragmented written terms, without expanding
this submission into a marketplace, finance product, or legal-analysis tool.

## Built with

Next.js, React, TypeScript, Zod, OpenAI Responses API, GPT-5.6 Structured
Outputs, `pdfjs-dist`, Vitest, Playwright, Axe, GitHub Actions, and Codex.

## Evidence links

- Architecture: `docs/ARCHITECTURE.md`
- Evaluation: `docs/EVALUATION.md`
- Narrow GPT v3 correction result: `evals/live/v3-correction-result.json`
- Gallery: `docs/ASSET_MANIFEST.md`
- Three-minute script: `docs/VIDEO_SCRIPT.md`
- Release checklist: `docs/SUBMISSION_CHECKLIST.md`
- Product contract and provenance: `vision.md`, `docs/PROJECT_CONTRACT.md`, and
  `docs/PROVENANCE.md`
