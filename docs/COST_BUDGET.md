# Cost and call budget

## Current status

- Live calls made: **0**
- Paid evaluation runs made: **0**
- CI live-call allowance: **0**
- Offline synthetic fixtures measured: **20**
- Default local live-call cap: **1**, still requiring explicit enablement and
  authorization

TermsTrail is fully developed and verified against deterministic synthetic
fixtures before any paid call. `TERMS_TRAIL_LIVE_AI=0` is the committed default.
CI hard-sets the same value and receives no OpenAI secret.

Every authorized live call must record model, source hash, prompt version,
schema version, timestamp, purpose, outcome, and reported token usage in a
secret-free local run log at `.termstrail/live-runs.jsonl`. The file is ignored
by Git and never contains source content, raw output, or credentials.

The current estimator conservatively uses the GPT-5.6 Sol rates documented on
2026-07-15: $5 per million uncached input tokens, $0.50 per million cached input
tokens, $6.25 per million cache-write tokens, and $30 per million output tokens.
Before a call, TermsTrail reserves a worst-case amount from any configured
`TERMS_TRAIL_MAX_LIVE_USD` cap using the source type/page estimate, cache-write
pricing, and the 3,000-token output ceiling. Reported token usage is recorded
afterward. Reservations remain counted while different requests are in flight,
preventing parallel requests from racing past the cap. Simultaneous identical
requests share one provider attempt through the source-hash cache. A result is
not eligible for later reuse unless its terminal success record was written;
logging failure poisons that cache key and fails closed. The stricter call cap
is enforced independently.

Pricing reference: <https://developers.openai.com/api/docs/models/gpt-5.6-sol>

The committed twenty-fixture report costs $0 and is checked in CI. A small live
smoke set, broad smoke set, or full live evaluation requires an explicit
user-approved call or spend cap. Refreshing the interface or adding an unrelated
response must not reprocess unchanged content in the active session.
