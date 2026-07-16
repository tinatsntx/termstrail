# Architecture

TermsTrail is one Next.js and TypeScript application with a deliberately narrow
trust boundary: an extraction provider may interpret a source, while validated
application code owns arithmetic, completeness, status, evidence linkage, and
revision behavior.

```mermaid
flowchart LR
  subgraph Input["Transient synthetic input"]
    TXT["Pasted text"]
    PDF["PDF"]
    IMG["PNG or JPEG"]
  end

  subgraph Interpret["Interpretation boundary"]
    MOCK["Committed mock provider"]
    CACHE["Session hash cache"]
    LIVE["GPT-5.6 Responses API\nexplicit opt-in only"]
    SCHEMA["Strict Zod and Structured Output schema"]
  end

  subgraph Verify["Deterministic TypeScript"]
    EVIDENCE["Evidence reference validation"]
    MATH["Integer-cent reconciliation"]
    COVERAGE["Evidence Coverage and hard gates"]
    FINDINGS["Documented, missing, conditional,\nunexplained, changed"]
    DRAFT["Never-sent clarification draft"]
    REVISION["Revision diff"]
  end

  subgraph Experience["No-login judge workspace"]
    SOURCES["Source viewer"]
    TRAIL["Evidence trail"]
    RESULT["Current state"]
    EVAL["Measured evaluation drawer"]
    LAB["Private synthetic intake lab"]
  end

  TXT --> MOCK
  PDF --> MOCK
  IMG --> MOCK
  TXT --> CACHE
  PDF --> CACHE
  IMG --> CACHE
  CACHE -->|"cache miss and authorized"| LIVE
  MOCK --> SCHEMA
  LIVE --> SCHEMA
  SCHEMA --> EVIDENCE --> MATH --> COVERAGE --> FINDINGS --> DRAFT
  FINDINGS --> REVISION
  EVIDENCE --> SOURCES
  FINDINGS --> TRAIL
  COVERAGE --> RESULT
  DRAFT --> RESULT
  REVISION --> TRAIL
  SCHEMA --> LAB
```

## Invariants

- Every positive material finding resolves to a committed source, locator, and
  excerpt. A missing finding carries trigger evidence and a searched-source
  list, never fabricated positive evidence.
- All currency arithmetic uses integer cents and explicit charge/discount
  polarity. Model-generated arithmetic is ignored.
- Evidence Coverage is a fixed weighted rule. A high score cannot override a
  missing or unresolved critical baseline term.
- A later response adds one source and one extraction, preserves earlier
  evidence, and produces disjoint resolved, new, changed, and still-unresolved
  groups.
- Clarification text is deterministic, tied to actionable finding IDs, and
  remains `not_sent`.
- Live extraction requires an explicit flag, a local key, synthetic-only input,
  a call/spend cap, and a cache miss. Cache identity covers every
  request-affecting source detail; unique misses in a validated batch reserve
  their call count and summed spend atomically; admitted batches execute in
  order; an unlogged result is never reusable. CI forces live AI off and
  receives no key.
- Mixed-source intake derives the one-to-four source count on the server,
  rejects duplicate IDs and file fields, bounds the multipart stream before form
  parsing, validates every source before any provider call, and submits one
  whole bundle for provider-level atomic admission.
- The no-login workspace can demonstrate malformed-file and provider-refusal
  behavior through deterministic offline state controls. These controls never
  invoke the live route.

## Runtime paths

| Path                         | Provider       | Network                           | Purpose                                  |
| ---------------------------- | -------------- | --------------------------------- | ---------------------------------------- |
| One-click sample             | Committed mock | None                              | Canonical no-login demonstration         |
| Private synthetic intake lab | Guarded route  | None unless explicitly enabled    | Mixed-source fictional workflow          |
| Offline evaluation           | Committed mock | None                              | Twenty measured synthetic fixtures       |
| Optional live routes         | GPT-5.6        | OpenAI only after explicit opt-in | Separately authorized synthetic analysis |

There is no account, database, dealer integration, external sending, payment,
credit, or persistent upload store.

## Verification layers

1. Zod schemas validate source documents, extractions, findings, snapshots,
   revisions, and drafts.
2. Unit tests prove currency, hard gates, evidence references, exact canonical
   outputs, cache identity and reuse, atomic concurrent batch admission,
   duplicate single-flight, reservation cancellation, refusal/malformed
   behavior, and evaluation metrics.
3. The Chromium journey proves the no-login initial-to-response loop,
   accessibility, keyboard behavior, and zero live-route requests.
4. `npm run eval:check` detects stale measured results.
5. `npm run submission:check` validates every gallery hash and dimension, local
   document link, and a source fingerprint that becomes stale after any app,
   fixture, evaluation, dependency, or capture-logic change.
6. `npm run video:check` validates the private MP4's audio/video tracks,
   duration, dimensions, hashes, zero-live-request manifest, narration script,
   and the same source fingerprint.
7. GitHub Offline CI runs the complete gate from a locked install without
   credentials or paid calls.
