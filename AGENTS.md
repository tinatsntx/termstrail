# TermsTrail agent instructions

`vision.md` is the product source of truth. Work in cohesive user-workflow
missions and keep the main branch runnable at mission boundaries.

## Non-negotiable boundaries

- Never open, clone, import from, or copy OTDZEN implementation.
- Use only synthetic, fictional demonstration data.
- Keep `TERMS_TRAIL_LIVE_AI=0` as the default and never call a paid API from
  tests or CI.
- Cache every authorized live extraction by source hash, model, prompt version,
  and schema version.
- Let TypeScript calculate arithmetic, coverage, status, evidence validation,
  and revision diffs.
- Never send a clarification draft or contact a dealer automatically.
- Never describe a deal as fair, good, fraudulent, legal, illegal, safe to sign,
  or best-priced.
- Do not add authentication, persistent storage, payments, credit, financing, or
  real customer data.
- Run `npm run ci` before guarded direct pushes to `origin/main`; never
  force-push.
- Do not open a pull request or trigger GitHub Code Review unless the user
  explicitly asks.

## Implementation preferences

- Keep one small Next.js and TypeScript application.
- Prefer source-linked, deterministic, tested capability over passive panels or
  speculative layers.
- Preserve the provider boundary: default committed mock extraction and explicit
  fail-closed live extraction.
- Batch related changes into coherent commits and keep the worktree clean at
  mission boundaries.
