# Cost and call budget

## Current status

- Live calls made: **0**
- Paid evaluation runs made: **0**
- CI live-call allowance: **0**
- Default local live-call cap: **1**, still requiring explicit enablement and
  authorization

TermsTrail is fully developed and verified against deterministic synthetic
fixtures before any paid call. `TERMS_TRAIL_LIVE_AI=0` is the committed default.
CI hard-sets the same value and receives no OpenAI secret.

Every authorized live call must record model, source hash, prompt version,
schema version, timestamp, purpose, outcome, and reported token usage in a
secret-free local run log. A broad smoke set or full live evaluation requires an
explicit user-approved call or spend cap. Refreshing the interface or adding an
unrelated response must not reprocess unchanged content.
