# Submission asset manifest

All gallery material is captured from the real TermsTrail production build with
fictional Ridgeway Motors / Meridian LX data. No live model route is called.

Regenerate after a production build:

```bash
npm run capture:submission
npm run submission:check
```

Capture always creates a fresh production build first. It also writes
`public/submission/manifest.json` with SHA-256 hashes for every PNG and a
fingerprint over the app source, pinned runtime, build configuration, package
lock, evaluation report, and capture logic. CI recomputes that fingerprint, so a
UI, fixture, or build-configuration change makes the gallery stale until it is
deliberately recaptured and inspected.

The final private gallery and narrated video share source fingerprint
`fede9eee0acf8605a480b4425defc060ac88ebd1566a088be40cea44075253c2`.

| Asset                                        |        Size | Moment                       | Suggested caption                                                                                                              |
| -------------------------------------------- | ----------: | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `public/submission/01-landing.png`           | 1440 × 1000 | No-login landing screen      | Open a complete fictional quote trail with one click—no account, upload, key, or live call.                                    |
| `public/submission/02-initial-trail.png`     | 1440 × 1000 | Initial result               | TermsTrail derives 82% Evidence Coverage, a $2,220 unexplained amount, and three unresolved conditions.                        |
| `public/submission/03-source-evidence.png`   | 1440 × 1000 | Finding-to-source inspection | A missing APR is shown as absent while its triggering payment claim remains traceable to the supplied source.                  |
| `public/submission/04-revised-trail.png`     | 1440 × 1000 | Dealer-response revision     | The response explains the $2,220 without endorsing it and separates resolved, new, changed, and still-unresolved findings.     |
| `public/submission/05-evaluation.png`        | 1440 × 1000 | Recorded-live proof          | The offline report stays separate while the saved hero, original suite stop, and narrow v3 correction pass remain inspectable. |
| `public/submission/06-mobile-sample.png`     |   390 × 844 | Phone-width workspace        | The same evidence-linked sample remains usable at a phone viewport.                                                            |
| `public/submission/07-mobile-evaluation.png` |   390 × 844 | Phone-width evaluation       | Measured results remain legible and keyboard-accessible in the narrow drawer.                                                  |

## Alt text

1. TermsTrail landing page with the headline “See what the deal says—and what it
   does not” and a button to open a fictional sample.
2. Three-column TermsTrail workspace showing synthetic sources, evidence-linked
   findings, and an initial review-required result.
3. TermsTrail evidence view following a missing-APR finding to the related
   monthly-payment source excerpt.
4. Revised TermsTrail workspace after a fictional dealer response, with the
   unexplained amount reduced to zero and revision groups visible.
5. Lower TermsTrail evaluation drawer showing scope limits and the expanded
   recorded GPT-5.6 hero proof with its model, source-linked claim count,
   deterministic $2,220 discrepancy, disclosed original suite stop, and narrow
   v3 correction pass.
6. Phone-width TermsTrail sample showing the synthetic case header and source
   workspace.
7. Phone-width TermsTrail evaluation drawer showing measured offline metrics.

## Private narrated demo

`public/submission/termstrail-demo-draft.mp4` is a 2:58 production-build capture
of the same synthetic workflow and recorded-live proof at 1440 × 1000. It
contains H.264 video and AAC mono **AI-generated narration** made with one
separately authorized OpenAI Speech request using the pinned
`gpt-4o-mini-tts-2025-12-15` model and `marin` voice; it is not a human voice or
a public upload. The artifact is 8,112,278 bytes with SHA-256
`c0e81695c50903a16a7cfe31d776c827b6c374a4302fcfb66125408a0ad05da9`.

The saved 149.056-second Speech response used a streaming WAV size placeholder,
so the already-received audio was duration-checked and tempo-adjusted locally to
178 seconds with zero additional API requests. The provider returned no exact
usage or charge; the evidence records one Speech request and a $0.15
authorization gate, not an exact cost or provider-enforced ceiling.

`public/submission/video-manifest.json` binds the MP4 to the current source
fingerprint, narration script, request and recovery scripts, encoder,
dimensions, duration, tracks, and file hash. Capture observed zero requests to
either `/api/live-extract` or `/api/live-trail`. `npm run capture:video`
regenerates the fully offline local-narration base. The OpenAI voice is never
generated by CI and requires a new explicit authorization before any future
provider request. Validate either accepted artifact with:

```bash
npm run capture:video
npm run voice:reapply -- --from-saved-response
npm run video:check
```

The synthetic PNG gallery may accompany the authorized public application. The
private MP4 and its video manifest remain excluded from Render web-service
builds and require separate user authorization before any public upload.
