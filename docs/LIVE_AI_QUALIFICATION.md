# Live AI qualification

Status: **original suite stopped; narrow v3 correction passed**. The corrected
synthetic hero passed every gate; the next sparse-message case returned valid,
source-linked claims but omitted integer-cent normalization for two monetary
fields, so the original suite stopped. One later, separately authorized request
reran only that fixture under v3 and passed. The broader suite was not resumed.

## Measured requests

All four requests used the exact `gpt-5.6` alias and returned `gpt-5.6-sol`
through the Responses API with `store: false`, low reasoning, no tools, and no
SDK retries. Requests 1–3 used the original 2,500-token output ceiling. Request
4 used the reviewed v3 correction contract's 512-token ceiling and exact
one-request/$0.10 local process cap.

Request 1 belonged to the earlier v1 attempt. The authorized rerun's exact v2
contract applies to requests 2 and 3 and is committed at
`evals/live/provenance/qualification-v2-request-contract.json`. Request 4 is
bound to
`evals/live/provenance/qualification-v3-correction-request-contract.json`.
Deterministic tests reconstruct the complete v2 and v3 request bodies, their
source bytes/text, strict JSON schemas, and pinned code fingerprints. The
summary's `tools: 0` is a count; the wire requests omitted the `tools` property.

|   # | Synthetic fixture       | Provider result | Qualification result             |      Input | Cache write | Cached input |    Output |      Total |  Estimated cost |
| --: | ----------------------- | --------------- | -------------------------------- | ---------: | ----------: | -----------: | --------: | ---------: | --------------: |
|   1 | `hero-composite`        | Failed closed   | Canonical validation not reached |      3,753 |       3,750 |            0 |     1,892 |      5,645 |     $0.08021250 |
|   2 | `hero-composite`        | Succeeded       | **Passed all hero gates**        |      5,106 |       5,103 |            0 |     1,653 |      6,759 |     $0.08149875 |
|   3 | `vague-payment-message` | Succeeded       | Expected-claim gate failed       |      2,056 |       2,053 |            0 |       263 |      2,319 |     $0.02073625 |
|   4 | `vague-payment-message` | Succeeded       | **Passed v3 correction check**   |      1,775 |       1,772 |            0 |       281 |      2,056 |     $0.01952000 |
|     | **Project GPT total**   |                 |                                  | **12,690** |  **12,678** |        **0** | **4,089** | **16,779** | **$0.20196750** |

The first attempt's immutable local log recorded `$0.075525` before the
cache-write pricing rule was corrected. The table recomputes that request from
its unchanged usage metadata at $5/M ordinary input, $6.25/M cache-write,
$0.50/M cached input, and $30/M output. Costs are dated estimates, not invoices.

## Hero result

The accepted hero was schema-valid and every claim resolved to supplied
synthetic evidence. Deterministic TypeScript—not GPT-5.6—calculated
$32,490 in
supported components, compared the $34,710 stated total, and found the
expected $2,220 unexplained difference. Conditional financing remained
conditional; APR, finance term, and product optionality remained missing; the
unsent clarification draft linked back to the unresolved findings. No
unsupported claim or legal, financial, fairness, fraud, or safe-to-sign
conclusion was found.

The sanitized result is committed in `evals/live/recorded-hero-result.json` and
is labeled as a recorded GPT-5.6 result generated from synthetic data. It does
not make a new request when used.

## Additional-fixture stop

The vague-message response was also schema-valid and evidence-valid. It
correctly extracted the conditional `$625 per month` and `$2,000 down payment`
claims with `if approved`, but omitted `amountCents` for both. This was a
normalization miss, not a hallucination. The runner stopped immediately, so
`conditional-incentive-image` and `dealer-response-revision` were not run;
`complete-worksheet` remains in the deterministic offline suite.

The smallest correction is implemented under prompt/schema version
`vehicle-quote-evidence-v3` / `vehicle-quote-evidence-schema-v3`: monetary
evidence fields cannot select the non-monetary Structured Output branch, and the
prompt explicitly requires cents for informational currency claims.

The exact one-fixture v3 request returned both supported monetary claims with
integer-cent values and retained their source conditions:
$625 is 62,500 cents
and remains conditioned on a $2,000 down payment and
approval; $2,000 is 200,000 cents and remains conditioned on approval. All six
schema, evidence, expected-claim, unsupported-claim, advice-boundary, and
normalization gates passed. This verifies only the narrow correction, not the
broader suite.

## Boundaries and artifacts

- GPT API requests used: **4 of the historical 5-request mission cap**. The one
  unspent slot is not authorization; zero further requests are authorized.
- Cumulative GPT estimated cost: **$0.20196750**.
- Separate Speech narration requests: **1**; total OpenAI project requests:
  **5**. The Speech response did not provide exact billable usage.
- Cache replay: not run because the additional-fixture failure required an
  immediate stop.
- Projected cost for 15 comparable requests: **$0.75737813**, using 15 times the
  measured mean of the four GPT requests. This estimate is neither a plan nor
  authorization.
- Full 20-case evaluation remains offline and makes zero live calls.
- CI remains hard-disabled for live AI and has no OpenAI credential.
- No real data, external message, public deployment, visibility change, Site
  publication, upload, feedback submission, or Devpost action occurred.

Machine-readable evidence is in `evals/live/qualification-summary.json` and
`evals/live/v3-correction-result.json`. Ignored attempt logs and the one-time
correction lock remain locally hash-preserved. No credential, provider response
ID, or raw provider response is included in tracked evidence.

The committed request contract and v2 schema make the paid request semantics
independently reproducible without exposing a key or provider response ID. They
do not independently authenticate the untracked raw provider response; the
sanitized accepted hero, usage, gates, and hashes remain the recorded evidence.

The correction harness rebuilt the reviewed 12,151-byte request, schema, source,
reservation, and relevant-code hashes before creating its one-time lock. The
authorized process pinned contract SHA-256
`0ca3cbbe522f03f0af39d7b013a132d5adb68ea754b102e93df414d004e42570`, allowed one
request, disabled retries and tools, set `store: false`, capped output at 512
tokens, and enforced a
$0.10 local process limit. Its conservative
preflight reservation was $0.09450375;
the completed request's usage-based estimate was $0.01952000.

The materializer accepted the result only after the lock, exact request count,
terminal run-log evidence, request/code fingerprints, and all six gates matched.
The sanitized result contains no provider response ID. The consumed one-time
authorization cannot be reused, and the broader live suite remains stopped.
