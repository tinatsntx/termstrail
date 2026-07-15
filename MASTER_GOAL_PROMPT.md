# TermsTrail Master Goal Prompt

## Active Goal V1 — Build, verify, and prepare the Build Week submission

### One-line execution command

```text
Execute MASTER_GOAL_PROMPT.md Active Goal V1 for TermsTrail. Starting from the current workspace, create and configure the private GitHub repository tinatsntx/termstrail if it does not exist, establish a clean timestamped baseline on main, and build TermsTrail into a stable, evidence-linked vehicle-quote verification product, a coherent no-login synthetic demonstration, a measured evaluation suite, and a submission-ready project under the boundaries in vision.md. Work in cohesive user-workflow missions rather than micro-slices. Continue autonomously through safe local, test, synthetic-data, private-GitHub, CI, and development work. Use one primary writer and only short-lived scoped helper agents when they clearly save time. Prefer runnable capability, source-linked evidence, deterministic verification, consolidation, and end-to-end tests over passive panels, speculative abstractions, docs-only churn, broad refactors, or CI-only commits. Keep live AI disabled by default, cache model results, never call paid APIs from CI, and do not perform paid live evaluation until explicitly enabled. Run local quality gates before guarded direct pushes to origin/main, do not trigger GitHub Code Review, and batch related work into coherent commits. Stop only for missing GitHub authentication or permissions, secrets that must be supplied by the user, public repository visibility, public deployment or ChatGPT Site publication, real customer data, external sending, legal or financial advice behavior, paid or destructive vendor actions, or any attempt to copy OTDZEN implementation. Continue all other safe work when one protected boundary is reached.
```

---

## 1. Mission

Build **TermsTrail**, a new standalone OpenAI Build Week project that converts dealer advertisements, screenshots, messages, worksheets, and quotes into an evidence-linked vehicle-deal trail.

The product must show what is:

- **Documented**
- **Missing**
- **Conditional**
- **Unexplained**
- **Changed**

It must then calculate deterministic Evidence Coverage, identify the current status, link every material finding to its source, prepare the next precise clarification request, and update the trail when a later dealer response is added.

The product contract is defined by `vision.md`. Treat that file as the product source of truth unless the user explicitly changes it.

## 2. Starting assumptions

- The project may begin in an empty local workspace.
- The GitHub owner is `tinatsntx`.
- The intended repository is `tinatsntx/termstrail`.
- The default branch is `main`.
- The repository must be newly created and must not be a fork of OTDZEN.
- The repository should remain **private initially** unless the user explicitly authorizes public visibility.
- All demonstration data must be synthetic and fictional.
- The implementation should be a single coherent Next.js and TypeScript application unless repository evidence strongly justifies a simpler equivalent.
- There is no need to wait for Build Week credits to begin. Build the complete offline path, mock provider, deterministic engine, interface, fixtures, and tests first.

## 3. GitHub bootstrap and repository ownership

Codex is responsible for setting up the project in GitHub as well as writing the application.

### 3.1 Verify access

1. Inspect the current directory and Git state.
2. Run `gh auth status` or the environment-equivalent check.
3. Verify access to the `tinatsntx` GitHub account.
4. Check whether `tinatsntx/termstrail` already exists.
5. If authentication or repository-creation permission is missing, stop only for that credential or authorization step and report the exact command or setting required. Do not spend credits on speculative workarounds.

### 3.2 Create or connect the repository

If the repository does not exist:

1. Initialize the local project without importing files from OTDZEN.
2. Create `tinatsntx/termstrail` as a private GitHub repository.
3. Set `main` as the default branch.
4. Use this description: `Evidence-linked vehicle quote verification for OpenAI Build Week.`
5. Add the `origin` remote.
6. Create a timestamped baseline commit before feature implementation.
7. Push the baseline to `origin/main`.

If the repository already exists:

1. Inspect it before editing.
2. Confirm it is not a fork and does not contain copied OTDZEN implementation.
3. Preserve legitimate existing TermsTrail work.
4. Start from a clean `main`; do not overwrite remote history.

Do not add an open-source license without user instruction.

### 3.3 Required GitHub project files

Create and maintain:

```text
README.md
vision.md
MASTER_GOAL_PROMPT.md
AGENTS.md
.env.example
.gitignore
.nvmrc or an equivalent pinned runtime file
.github/workflows/ci.yml
docs/PROJECT_CONTRACT.md
docs/PROVENANCE.md
docs/AI_BOUNDARY.md
docs/COST_BUDGET.md
docs/EVALUATION.md
docs/DEMO_SCRIPT.md
docs/BUILD_STATUS.md
```

GitHub Actions CI must run only offline checks and must never require an OpenAI API key or call a paid model.

### 3.4 Git workflow

- Use one primary Codex writer.
- Use at most two short-lived helper agents per mission, and only for clearly bounded read-only analysis, isolated tests, or a non-overlapping component.
- Do not spawn agents for routine edits, repeated repo summaries, or cosmetic work.
- Work directly on `main` for this time-limited build.
- Do not trigger GitHub Code Review.
- Do not open pull requests unless the user asks.
- Run local gates before every push.
- Batch related changes into cohesive commits.
- Keep the working tree clean at mission boundaries.
- Never force-push or rewrite published history.
- Never commit secrets, API keys, raw real-world documents, or user data.

## 4. Product architecture

Use one small application rather than a service mesh.

### 4.1 Default stack

- Next.js
- TypeScript
- React
- Tailwind CSS or the default minimal styling system
- Zod or JSON Schema for Structured Outputs
- OpenAI Responses API behind a provider adapter
- Vitest or Jest for unit tests
- Playwright for one critical end-to-end path
- Browser/session state only; no database

Choose the current stable versions available in the environment, pin them, and document them. Do not repeatedly upgrade dependencies during Build Week.

### 4.2 Required architecture boundary

```text
Source input
  → source normalization and hashing
  → mock or OpenAI extraction provider
  → schema validation
  → deterministic reconciliation
  → Evidence Coverage and hard gates
  → evidence-linked findings
  → clarification request
  → later-source extraction only
  → deterministic revision diff
```

### 4.3 Provider modes

Implement two modes behind one interface:

#### Mock mode — default

- Works without an API key.
- Powers the one-click synthetic demo.
- Uses committed, schema-valid fixture outputs.
- Supports all interface and deterministic tests.

#### Live OpenAI mode — explicit opt-in

- Uses GPT-5.6 through the Responses API.
- Uses Structured Outputs.
- Accepts PDF, image, and pasted text inputs.
- Returns evidence claims with source identifiers, page or image references, short excerpts, confidence, conditions, and unresolved statements.
- Is enabled only when required environment flags and an API key are present.
- Fails closed to a clear mock/offline or retry state; it must not silently invent a successful analysis.

## 5. Cost and credit discipline

The user is beginning before promotional credits arrive. Treat cost control as a product requirement.

### 5.1 Default behavior

- `TERMS_TRAIL_LIVE_AI=0` by default.
- No live model call during ordinary development, local tests, preview builds, or CI.
- Do not block offline implementation on an API key.
- Build schemas, fixtures, deterministic logic, UI, and end-to-end flows against mock outputs first.

### 5.2 Cache every live extraction

Cache by:

```text
SHA-256(source bytes or normalized text)
+ model identifier
+ prompt version
+ schema version
```

Unchanged sources must never be reprocessed merely because the UI was refreshed or a new dealer response was added. Analyze only newly added or materially changed sources.

### 5.3 Bound each live request

- Limit the Build Week prototype to four sources per trail.
- Enforce conservative file-size and page-count limits and document them.
- Reject unsupported or oversized files clearly before calling the model.
- Keep extraction instructions concise and schema-driven.
- Do not use the model for arithmetic, Evidence Coverage, status logic, formatting, synthetic fixture generation, or routine copy.
- Return clarification points in the extraction output when useful; assemble the final message deterministically.

### 5.4 Live evaluation policy

- Create twenty synthetic fixtures and ground truth offline.
- During development, run live smoke evaluation only on the smallest representative set needed to validate the integration.
- Run the full live set only after the end-to-end loop is stable.
- Do not rerun the full live set unless a material change to extraction, prompt, schema, or model justifies it.
- Record model identifier, source hash, schema/prompt version, timestamp, purpose, success/failure, and reported usage for each live call.
- Maintain `docs/COST_BUDGET.md` and a machine-readable local cost/run log that contains no secrets.
- If the environment exposes a user-defined spend or call cap, enforce it. If no cap is provided, stop before any broad batch run and request authorization rather than assuming unlimited spend.

### 5.5 Codex usage discipline

- Inspect once, plan once, then implement in cohesive missions.
- Avoid repeated full-repository summaries.
- Avoid micro-commits and speculative branches.
- Prefer direct edits and local verification over extended discussion.
- Use helper agents sparingly.
- Do not rebuild solved components for stylistic reasons.
- Do not run expensive commands repeatedly without a material code change.

## 6. Product requirements

### 6.1 One-click synthetic demonstration

A judge must be able to launch the canonical fictional deal without signing in, uploading a file, or supplying an API key.

Use:

- Dealer: Ridgeway Motors
- Vehicle: 2026 Meridian LX
- Reference: DEMO-VEHICLE-001
- Buyer: Jordan Sample

The canonical initial result should demonstrate:

```text
REVIEW REQUIRED
82% evidence coverage
$2,220 unexplained
3 unresolved conditions
```

The exact numbers must come from deterministic fixture data and calculations, not hard-coded display-only text disconnected from the engine.

### 6.2 Source intake

Support:

- PDF quote or worksheet
- JPEG or PNG screenshot
- pasted dealer message or email
- a later pasted dealer response

Process files transiently. Do not add authentication, persistent storage, listing scraping, email forwarding, or external sending.

### 6.3 Structured evidence

At minimum define and validate:

```text
SourceExtraction
EvidenceClaim
DealSnapshot
Finding
TrailRevision
ClarificationDraft
```

Every material finding must resolve to existing evidence or be explicitly marked as a missing-information finding that cannot have positive source evidence.

### 6.4 Deterministic reconciliation

Implement and test:

- currency parsing and normalization;
- itemized sum calculation;
- discount sign handling;
- stated versus calculated total;
- unexplained-dollar difference;
- Evidence Coverage weights;
- hard-gate status rules;
- evidence-reference validation;
- revision comparison;
- resolved, new, changed, and still-unresolved categorization.

### 6.5 Main interface

Use one coherent workspace:

- **Left:** sources and page/image/message context
- **Center:** evidence trail, calculations, and revision history
- **Right:** current status, Evidence Coverage, unexplained amount, unresolved conditions, findings, and clarification request

A user must be able to select a material finding and see the supporting source reference or excerpt.

### 6.6 Clarification request

Generate a concise buyer-controlled request tied to unresolved findings. It must be copyable but never sent automatically.

### 6.7 Dealer-response revision

Adding the synthetic response must:

- analyze only the new source in live mode;
- preserve earlier evidence;
- identify resolved findings;
- identify newly documented items;
- identify changed terms;
- retain unresolved items;
- recompute Evidence Coverage, status, and unexplained amount.

## 7. Safety, provenance, and prohibited behavior

### 7.1 OTDZEN boundary

Do not open, clone, import from, or copy implementation from OTDZEN while building TermsTrail unless the user explicitly requests a separate read-only comparison task. Never copy OTDZEN source files, prompts, routes, schemas, migrations, UI components, copy, branding, customer data, or production integrations.

TermsTrail may use only the general principles documented in `vision.md` and `docs/PROVENANCE.md`.

### 7.2 Consumer-safety language

Never output or imply:

- fair deal;
- good deal;
- safe to sign;
- legal or illegal;
- fraudulent;
- best price;
- financial, tax, lending, or legal advice.

Use factual states such as documented, missing, conditional, unexplained, changed, not comparable yet, review required, and comparable as documented.

### 7.3 Protected boundaries

Stop and request user authorization before:

- making the GitHub repository public;
- publishing a public deployment or ChatGPT Site;
- adding production secrets to GitHub or a hosting provider;
- incurring a broad live-model evaluation cost when no explicit cap is set;
- using any real buyer or dealer document;
- sending email, SMS, voice, webform, or other external communication;
- enabling payments, credit, identity, or financing flows;
- performing destructive, paid, or irreversible vendor actions;
- adding third-party trademarks or real dealership/vehicle branding;
- changing the project into legal or financial advice.

If one boundary blocks a task, continue all other safe local, synthetic, test, documentation, and private-GitHub work.

## 8. Mission sequence

Work in order. Do not begin later presentation work while the preceding product gate is failing.

### M0 — GitHub and reproducible baseline

Deliver:

- authenticated GitHub connection or exact auth blocker;
- private `tinatsntx/termstrail` repository;
- clean `main` baseline commit;
- pinned runtime and package manager;
- Next.js TypeScript skeleton;
- required docs and provenance statement;
- `.env.example` with live AI disabled;
- offline CI workflow;
- README with local setup;
- no secrets and no copied OTDZEN code.

Gate:

```text
fresh clone
→ install
→ lint
→ typecheck
→ unit tests
→ production build
```

### M1 — Offline vertical slice

Deliver:

- exact Zod/JSON schemas;
- canonical synthetic sources and expected outputs;
- mock extraction provider;
- deterministic reconciliation;
- Evidence Coverage and hard gates;
- initial result UI with source excerpts;
- unit tests for arithmetic and scoring.

Gate:

```text
one-click sample
→ schema-valid evidence
→ deterministic $2,220 difference
→ 82% Evidence Coverage
→ REVIEW REQUIRED
→ source-linked findings
```

### M2 — Live GPT-5.6 integration

Deliver:

- Responses API adapter;
- Structured Outputs;
- PDF, image, and text handling;
- source hash cache;
- fail-closed error handling;
- one deliberately authorized smoke case;
- recorded live output and usage metadata without secrets.

Gate:

```text
one synthetic live source
→ valid structured extraction
→ valid evidence references
→ deterministic reconciliation
→ no duplicate call on unchanged rerun
```

Do not run a broad live evaluation at this gate.

### M3 — Complete evidence-trail loop

Deliver:

- copyable clarification request;
- later dealer-response input;
- revision diff;
- resolved, new, changed, and still-unresolved findings;
- recomputed Evidence Coverage and status;
- critical Playwright path.

Gate:

```text
initial source set
→ findings
→ clarification request
→ dealer response
→ updated trail
```

### M4 — Evaluation and product hardening

Deliver:

- twenty synthetic fixtures with ground truth;
- offline deterministic evaluation for all twenty;
- small authorized live smoke set;
- full live evaluation only when explicitly enabled and justified;
- actual metrics and known failures;
- evaluation drawer in the judge-facing app;
- accessibility, loading, malformed-file, and refusal states;
- no paid model calls in CI.

Targets, to be reported as targets until measured:

| Metric | Target |
|---|---:|
| Structured-output validity | 100% |
| Deterministic arithmetic correctness | 100% |
| Critical-field extraction accuracy | ≥90% |
| Finding-category precision/recall | ≥90% |
| Source-reference resolvability | 100% |
| Clarification questions tied to findings | 100% |

Never convert targets into claimed results without running the evaluation.

### M5 — Submission readiness

After the user authorizes public actions, deliver:

- public working app deployment;
- one-click sample tested while logged out;
- final README and architecture diagram;
- ChatGPT Site explainer content and publication;
- screenshots and image gallery assets;
- three-minute narrated video script and capture checklist;
- Devpost-ready project story and links;
- final evaluation report;
- primary Codex `/feedback` session ID;
- verified submission checklist.

The working app and repository remain the source of truth; the ChatGPT Site is the judge-facing explainer and link hub, not the only deployment.

## 9. Local and CI quality gates

Before each guarded push, run the relevant commands and fix failures:

```text
format check
lint
typecheck
unit tests
production build
critical end-to-end test when applicable
```

CI must be reproducible from a clean checkout and must not depend on `.env.local`, an API key, external dealer services, or live OpenAI calls.

## 10. Scope control and cut order

If time slips, cut in this order:

1. Decorative animation
2. Precise bounding boxes inside PDFs or images
3. Multiple public demo scenarios
4. Exportable report
5. Tablet-specific polish
6. Public user upload, while preserving the no-login synthetic sample

Do not cut:

- GPT-5.6 multimodal extraction;
- Structured Outputs;
- deterministic arithmetic;
- source evidence;
- Evidence Coverage;
- clarification request;
- dealer-response revision;
- measured evaluations;
- public working demonstration.

Do not add new product surfaces after the core trail works. Improve reliability, clarity, evidence, and the demo instead.

## 11. Definition of done

Active Goal V1 is complete only when:

- the GitHub repository exists and has a clean, coherent history;
- a fresh clone passes offline CI locally;
- the no-login sample demonstrates the exact core loop;
- every material finding has a resolvable source reference;
- deterministic code computes the stated-versus-calculated difference;
- Evidence Coverage and status are rule-based and tested;
- the later dealer response updates the trail correctly;
- live AI is bounded, cached, explicit, and absent from CI;
- actual evaluation results and known failures are published;
- no OTDZEN implementation or real customer data is present;
- no message is sent and no legal or financial conclusion is made;
- public assets work after explicit publication authorization;
- the app, repository, README, Site, video, and Devpost package are submission-ready;
- the primary Codex `/feedback` session ID is recorded.

## 12. Reporting format

At the end of each mission, report only:

1. **Mission completed**
2. **Runnable user capability added**
3. **Files and commits changed**
4. **Local and CI checks run with results**
5. **Live AI calls made and why**
6. **Budget/call status**
7. **Current blocker, if any**
8. **Next mission**

Do not spend tokens repeating the full project plan unless it changed.
