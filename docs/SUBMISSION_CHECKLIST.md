# Submission checklist

Last prepared: 2026-07-16. This checklist separates verified private work from
protected public actions. A checked item requires direct evidence; placeholders
are never treated as complete.

## Product and private release candidate

- [x] Private, non-fork `tinatsntx/termstrail` repository with `main` as the
      default branch.
- [x] Timestamped baseline and prior coherent mission commits; the exact
      one-request correction gate is complete and materialized in the current
      private release candidate.
- [x] No-login fictional sample covers the initial finding → clarification →
      response → revised trail loop.
- [x] Private synthetic intake lab accepts one to four mixed fictional sources,
      derives limits on the server, preflights every source, and is covered by a
      zero-live-call browser journey.
- [x] Every material positive finding has a resolvable source reference; missing
      findings preserve absence semantics.
- [x] Deterministic arithmetic, Evidence Coverage, hard gates, and revision
      behavior are tested.
- [x] Live AI is explicit, bounded, cached, disabled by default, and impossible
      in CI.
- [x] Exact secret-free GPT v2, exercised GPT v3 correction, and OpenAI Speech
      request contracts are present and deterministically reconstructed in
      tests; the sanitized passed v3 result contains no provider response ID.
- [x] Twenty-fixture evaluation results and one known failure are committed.
- [x] Final README, architecture, Site copy, Devpost story, video script, and
      gallery manifest are prepared in the current private candidate.
- [x] Recaptured and visually inspected all seven synthetic screenshots from the
      final post-correction source; `npm run submission:check` verifies their
      shared source fingerprint and zero live-route requests.
- [x] Recaptured the final 178-second private MP4 and locally reapplied the
      saved, hash-verified OpenAI narration with zero additional API requests.
      Video/source checks and representative-frame inspection passed; no upload
      or public publication occurred.
- [x] The video uses one separately authorized OpenAI Speech request with
      `marin`; its adjacent copy clearly discloses that the voice is
      AI-generated, and the manifest records zero additional recovery calls.
- [x] The complete local `npm run ci` gate passed after the correction outcome
      and artifact recapture: formatting, lint, strict types, 22 test files /
      129 tests, all 20 evaluation fixtures, source-fresh gallery and video
      checks, production build, accessibility checks, and both Chromium
      journeys. Live AI was forced off.
- [x] The passed live hero is stored as a sanitized, clearly labeled recorded
      result; the original incomplete suite and the later narrow v3 correction
      pass are both disclosed without presenting either as a full live
      evaluation.
- [x] Fresh-clone `npm ci` and `npm run ci` proof at M5 implementation commit
      `b1ea35b` (clean clone; 64 tests and the complete Chromium journey
      passed).
- [x] Final no-secret clean-room `npm ci` and full `npm run ci` passed at
      committed post-correction candidate `69b0b1d`, with no `.env.local`, no
      inherited OpenAI key, and live AI forced off.
- [x] Latest historical private GitHub Offline CI proof at current remote
      `a9240fa`:
      [run 29444578404](https://github.com/tinatsntx/termstrail/actions/runs/29444578404)
      passed. Final candidate CI remains pending its guarded push.

## Protected actions requiring user authorization

- [x] Run the original cost-capped synthetic GPT-5.6 qualification and record
      secret-free usage metadata. It used **3** requests; the hero passed, then
      the first additional fixture stopped the incomplete qualification.
- [x] Run exactly one separately authorized v3 correction request under contract
      `0ca3cbbe522f03f0af39d7b013a132d5adb68ea754b102e93df414d004e42570`. It
      used `store: false`, no tools, no retries, 512 output tokens maximum, and
      a $0.10 local cap; the request passed all six gates for $0.01952000
      estimated cost. The broader suite was not resumed.
- [x] Create the private AI-generated narration with one separately authorized
      OpenAI Speech request. Current project total: **4 GPT + 1 Speech = 5
      OpenAI requests**.
- [ ] Explicitly authorize any new provider request after reviewing its exact
      purpose and cap. The correction authorization is consumed; zero further
      calls are authorized. The one unused historical mission slot is not
      authorization.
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

Publication, visibility changes, further live calls, external sending, and final
submission remain manual protected gates.
