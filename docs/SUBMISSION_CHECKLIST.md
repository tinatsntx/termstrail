# Submission checklist

Last prepared: 2026-07-15. This checklist separates verified private work from
protected public actions. A checked item requires direct evidence; placeholders
are never treated as complete.

## Product and private release candidate

- [x] Private, non-fork `tinatsntx/termstrail` repository with `main` as the
      default branch.
- [x] Timestamped baseline and coherent mission commits.
- [x] No-login fictional sample covers the initial finding → clarification →
      response → revised trail loop.
- [x] Every material positive finding has a resolvable source reference; missing
      findings preserve absence semantics.
- [x] Deterministic arithmetic, Evidence Coverage, hard gates, and revision
      behavior are tested.
- [x] Live AI is explicit, bounded, cached, disabled by default, and impossible
      in CI.
- [x] Twenty-fixture evaluation results and one known failure are committed.
- [x] Final README, architecture, Site copy, Devpost story, video script, and
      gallery manifest are committed.
- [x] Seven synthetic screenshots are generated from the production build and
      pass `npm run submission:check`.
- [x] A private, source-fresh, narrated synthetic MP4 is generated from the
      production build and passes `npm run video:check`; no upload or public
      publication has occurred.
- [x] Current private candidate passes the complete local `npm run ci` gate: 14
      test files, 70 tests, production build, source-fresh gallery/video checks,
      and the Chromium journey with critical/serious Axe checks.
- [x] Fresh-clone `npm ci` and `npm run ci` proof at M5 implementation commit
      `b1ea35b` (clean clone; 64 tests and the complete Chromium journey
      passed).
- [x] Private GitHub Offline CI proof at M5 implementation commit `b1ea35b`:
      [run 29441764565](https://github.com/tinatsntx/termstrail/actions/runs/29441764565)
      passed.

## Protected actions requiring user authorization

- [ ] Run a cost-capped synthetic GPT-5.6 smoke and record its secret-free usage
      metadata. Current live-call count: **0**.
- [ ] Change repository visibility, if the submission requires a public repo.
      Current visibility: **PRIVATE**.
- [ ] Publish the working app and record: `PENDING_PUBLIC_APP_URL`.
- [ ] Verify one-click sample and all assets while logged out at the public URL.
- [ ] Publish the ChatGPT Site and record: `PENDING_CHATGPT_SITE_URL`.
- [ ] Review the private draft, make any final editorial changes, and upload the
      approved video: `PENDING_VIDEO_URL`.
- [ ] Create/update the Devpost entry: `PENDING_DEVPOST_URL`.
- [ ] Run the primary Codex `/feedback` flow and record:
      `PENDING_CODEX_FEEDBACK_SESSION_ID`.

## Final public-link audit

- [ ] Public app loads with no account and no console/network errors.
- [ ] Public sample reaches exact initial 82% / $2,220 / 3-condition result.
- [ ] Dealer response reaches exact revised 93% / $0 / 2-condition result.
- [ ] Evaluation drawer and `/evaluation-results.json` work publicly.
- [ ] Phone-width layout, keyboard path, and critical/serious accessibility scan
      pass on the deployed build.
- [ ] Repository, app, Site, video, and Devpost links are mutually consistent.
- [ ] No credential, real customer data, OTDZEN material, or unapproved
      third-party branding is present.
- [ ] Submission language makes no legal, financial, tax, fairness, fraud, or
      contract-safety conclusion.

## Release commands

```bash
npm ci
npx playwright install chromium
npm run ci
npm run submission:check
npm run video:check
```

Publication, visibility changes, secret configuration, live calls, external
sending, and final submission remain manual protected gates.
