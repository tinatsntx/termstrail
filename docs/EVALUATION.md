# Evaluation

TermsTrail has a committed, deterministic evaluation over twenty fictional
vehicle-quote fixtures with source documents, extraction outputs, and separate
ground truth. The runner passes every fixture through the mock extraction
adapter, strict schemas, reconciliation engine, evidence-reference validator,
and clarification generator.

Measured at `2026-07-15T17:51:18.000Z`:

| Metric                                   |       Target |            Result |
| ---------------------------------------- | -----------: | ----------------: |
| Structured-output validity               |         100% |    100% (20 / 20) |
| Deterministic arithmetic correctness     |         100% |    100% (20 / 20) |
| Critical-field extraction accuracy       | at least 90% | 99.7% (331 / 332) |
| Finding-category precision               | at least 90% |  97.44% (38 / 39) |
| Finding-category recall                  | at least 90% |    100% (38 / 38) |
| Source-reference resolvability           |         100% |    100% (20 / 20) |
| Clarification questions tied to findings |         100% |    100% (20 / 20) |
| End-to-end fixture outcome agreement     | at least 90% |     95% (19 / 20) |

The one known failure is intentional and visible: `mock-misses-apr` supplies an
APR in source ground truth while its committed mock extraction omits that APR.
The downstream engine correctly creates a missing-APR finding, so the fixture
does not agree with ground truth and the miss lowers both critical-field
accuracy and finding precision. This guards against a falsely perfect suite.

These results measure committed synthetic inputs and mock outputs. They are not
a claim about live-model or OCR accuracy. PDF and image fixtures exercise the
evidence contracts and deterministic trail, not visual OCR quality. TermsTrail
also displays documented tax amounts without independently calculating tax rates
or providing legal or financial advice.

Run or verify the report locally:

```bash
npm run eval
npm run eval:check
```

The machine-readable artifact is committed at `public/evaluation-results.json`;
the judge-facing app exposes the same report in its Evaluation drawer. CI
regenerates the report in memory and fails if the committed artifact is stale.
Offline evaluation never contacts an external service.

The same drawer includes two runnable offline failure demonstrations: a
malformed-file rejection and a provider-refusal state. They make failure
behavior inspectable without pretending a paid model was exercised. The Chromium
workflow activates both states and asserts that neither makes a request to
`/api/live-extract`.

The original live qualification status remains
`stopped_on_additional_fixture_failure`. Three paid synthetic requests were
made: the first hero failed closed at canonical validation, the corrected hero
passed every gate, and the vague-message case was schema/evidence-valid but
failed expected monetary normalization. No unsupported claim was found, and no
later suite fixture ran.

One separately authorized post-stop v3 correction request reran only the
vague-message fixture. It returned exact cent values with source conditions,
passed all six gates, and cost an estimated $0.01952000. The broader live suite
was not resumed. This narrow result does not change the scope of the twenty-case
offline metrics above; see `docs/LIVE_AI_QUALIFICATION.md`. CI permits zero paid
calls, and no further provider request is authorized.
