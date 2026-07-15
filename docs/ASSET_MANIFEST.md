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
fingerprint over the app source, package lock, evaluation report, and capture
logic. CI recomputes that fingerprint, so a UI or fixture change makes the
gallery stale until it is deliberately recaptured and inspected.

| Asset                                        |        Size | Moment                       | Suggested caption                                                                                                          |
| -------------------------------------------- | ----------: | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `public/submission/01-landing.png`           | 1440 × 1000 | No-login landing screen      | Open a complete fictional quote trail with one click—no account, upload, key, or live call.                                |
| `public/submission/02-initial-trail.png`     | 1440 × 1000 | Initial result               | TermsTrail derives 82% Evidence Coverage, a $2,220 unexplained amount, and three unresolved conditions.                    |
| `public/submission/03-source-evidence.png`   | 1440 × 1000 | Finding-to-source inspection | A missing APR is shown as absent while its triggering payment claim remains traceable to the supplied source.              |
| `public/submission/04-revised-trail.png`     | 1440 × 1000 | Dealer-response revision     | The response explains the $2,220 without endorsing it and separates resolved, new, changed, and still-unresolved findings. |
| `public/submission/05-evaluation.png`        | 1440 × 1000 | Evaluation drawer            | Twenty synthetic fixtures report actual metrics, limitations, and one deliberately visible extraction miss.                |
| `public/submission/06-mobile-sample.png`     |   390 × 844 | Phone-width workspace        | The same evidence-linked sample remains usable at a phone viewport.                                                        |
| `public/submission/07-mobile-evaluation.png` |   390 × 844 | Phone-width evaluation       | Measured results remain legible and keyboard-accessible in the narrow drawer.                                              |

## Alt text

1. TermsTrail landing page with the headline “See what the deal says—and what it
   does not” and a button to open a fictional sample.
2. Three-column TermsTrail workspace showing synthetic sources, evidence-linked
   findings, and an initial review-required result.
3. TermsTrail evidence view following a missing-APR finding to the related
   monthly-payment source excerpt.
4. Revised TermsTrail workspace after a fictional dealer response, with the
   unexplained amount reduced to zero and revision groups visible.
5. TermsTrail evaluation drawer showing twenty fixtures, measured percentages, a
   known failure, and protected live-evaluation status.
6. Phone-width TermsTrail sample showing the synthetic case header and source
   workspace.
7. Phone-width TermsTrail evaluation drawer showing measured offline metrics.

These PNGs are safe to publish only after the user authorizes public submission
actions and verifies the final public build.
