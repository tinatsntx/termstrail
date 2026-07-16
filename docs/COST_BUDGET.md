# Cost and call budget

## Current status

- GPT-5.6 requests made: **4** — three in the original stopped qualification and
  one narrow v3 correction check
- OpenAI Speech narration requests made: **1**
- Total OpenAI API requests made for the project: **5**
- Further authorized provider requests: **0**. One slot remains unused under the
  historical five-request GPT mission cap, but it is not authorization.
- Original qualification missions made: **1**, stopped on the first
  additional-case failure
- Narrow post-stop correction checks made: **1**, passed without resuming the
  broader suite
- GPT-5.6 estimated cumulative cost: **$0.20196750** (not an invoice)
- Speech exact cost: **unavailable**; the one request had a **$0.15
  authorization gate**, which was not a provider-enforced spend ceiling
- CI live-call allowance: **0**
- Offline synthetic fixtures measured: **20**
- Default local live-call cap: **1**, still requiring explicit enablement and
  authorization

TermsTrail was developed and verified against deterministic synthetic fixtures
before the bounded paid qualification. `TERMS_TRAIL_LIVE_AI=0` remains the
committed default. CI hard-sets the same value and receives no OpenAI secret.

Every authorized live call must record model, source hash, prompt version,
schema version, timestamp, purpose, outcome, and reported token usage in a
secret-free local run log at `.termstrail/live-runs.jsonl`. The file is ignored
by Git and never contains source content, raw output, or credentials.

The one video-narration request is separate from product extraction. Its pinned
model, voice, one-request count, raw-audio hash, local-recovery evidence, and
cost-availability disclosure are recorded in
`public/submission/video-manifest.json` and the exact secret-free request is in
`evals/live/provenance/openai-voice-request-contract.json`; no narration request
runs in CI. `npm run voice:reapply -- --from-saved-response` has no OpenAI
client and can remux the hash-verified saved WAV onto a fresh capture with zero
additional requests.

The current estimator conservatively uses the GPT-5.6 Sol rates documented on
2026-07-15: $5 per million uncached input tokens, $0.50 per million cached input
tokens, $6.25 per million cache-write tokens, and $30 per million output tokens.
Before a call, TermsTrail reserves a worst-case amount from any configured
`TERMS_TRAIL_MAX_LIVE_USD` cap using the source type/page estimate, cache-write
pricing, and the 2,500-token output ceiling. Reported token usage is recorded
afterward. For a validated multi-source bundle, cache hits and duplicates are
removed first; the provider then reserves the full call count and summed
worst-case cost of every unique miss in one mutation. Admitted batches execute
in order, so concurrent bundles cannot each start a paid partial batch. A failed
source cancels all later, unstarted reservations. Exact duplicate requests share
one provider attempt through the request-identity cache. A result is not
eligible for later reuse unless its terminal success record was written; logging
failure poisons that cache key and fails closed. The stricter call cap is
enforced independently.

Pricing reference: <https://developers.openai.com/api/docs/models/gpt-5.6-sol>

The committed twenty-fixture report costs
$0 and is checked in CI. The original
bounded live mission used 10,915 input tokens (10,906 cache-write), 0
cached-input tokens, and 3,808 output tokens. The corrected hero passed; the
vague-message case then stopped the run. The later narrow correction used 1,775
input tokens (1,772 cache-write), 0 cached-input tokens, and 281 output tokens.
The combined GPT total is 16,779 tokens and $0.20196750
estimated cost. Exact request evidence is in
`evals/live/qualification-summary.json` and
`evals/live/provenance/qualification-v2-request-contract.json`; the correction
record is `evals/live/v3-correction-result.json`. No further provider request is
authorized. Refreshing the interface or adding an unrelated response must not
reprocess unchanged content in the active session.

The v3 correction harness targeted only the prior `vague-payment-message` miss.
Its zero-call preflight computed a conservative
$0.09450375 reservation from the complete serialized request, a 512-token
framing buffer, and a 512-token output ceiling. The fresh process was configured
for exactly one request and a $0.10
local cap, with no retry path, no tools, and `store: false`. That cap was a
local estimate guard rather than a provider-enforced billing ceiling.

Execution pinned reviewed contract SHA-256
`0ca3cbbe522f03f0af39d7b013a132d5adb68ea754b102e93df414d004e42570`, made exactly
one API request, returned `gpt-5.6-sol`, passed all six gates, and recorded
$0.01952000 estimated cost. The one-time lock prevents rerunning it. The broader
live suite was not resumed, and no additional request is authorized.
