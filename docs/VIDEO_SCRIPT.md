# Three-minute narrated demo

Target length: 2:45–3:00. Use only the fictional Ridgeway Motors / 2026 Meridian
LX sample. Do not enable live AI for the recording.

The offline base draft can be regenerated deterministically on Windows with
local SAPI narration and a full FFmpeg build:

```bash
npm run capture:video
npm run voice:reapply -- --from-saved-response
npm run video:check
```

Capture starts a fresh production server with live AI disabled, records the real
no-login workflow at 1440 × 1000, and writes a manifest that binds the MP4 to
this narration, the capture script, and the current submission source
fingerprint. Upload and publication remain separately protected actions.

The Evaluation screen now visibly records that a later one-fixture v3 correction
passed while the broader live suite remained stopped. The authorized OpenAI
narration text below still describes the original suite stop accurately; the
adjacent on-screen evidence supplies the narrow post-stop result without a
second Speech request.

The current private release-candidate MP4 uses an **AI-generated OpenAI `marin`
voice**, not a human voice. One separately authorized Speech API request created
the narration; CI and the video capture route make no paid calls. Keep this
disclosure adjacent to the video anywhere it is presented.

`voice:reapply` contains no OpenAI client. It verifies the saved original Speech
response and remuxes that already-paid narration onto the fresh offline capture
with zero provider requests.

| Time      | Screen action                                                                          | Narration                                                                                                                                                                                                                                                                                                                                                                                          |
| --------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:15 | Show the landing screen and click **Open the Ridgeway sample**.                        | “A vehicle quote rarely arrives as one complete set of terms. TermsTrail turns the fragments into an evidence-linked trail so a buyer can see what is written, what is missing, and what changed.”                                                                                                                                                                                                 |
| 0:15–0:35 | Hold on the three-column workspace.                                                    | “This sample is entirely fictional and needs no login, upload, API key, or live call. Sources are on the left, the evidence trail is in the center, and the current state is on the right.”                                                                                                                                                                                                        |
| 0:35–0:58 | Point to the initial result and supported calculation.                                 | “Deterministic TypeScript—not the model—calculates thirty-two thousand four hundred ninety dollars from the listed items. The worksheet states thirty-four thousand seven hundred ten, leaving two thousand two hundred twenty dollars unexplained. Evidence Coverage is eighty-two percent, with three unresolved conditions, so the result is Review required.”                                  |
| 0:58–1:18 | Select the unexplained finding, then select the missing APR finding.                   | “Every positive material finding follows back to an exact source excerpt. Missing information is different: TermsTrail shows the payment claim that triggered the APR check, but it does not fabricate evidence for an APR that is absent.”                                                                                                                                                        |
| 1:18–1:33 | Show and copy the clarification request.                                               | “The next questions are assembled from unresolved finding IDs. The buyer can copy the draft, but TermsTrail never sends it or acts on the buyer’s behalf.”                                                                                                                                                                                                                                         |
| 1:33–1:58 | Click **Add fictional dealer response** and show the loading state.                    | “Now I’ll add the fixed fictional response. Only this new source is extracted; the earlier evidence remains intact. The response names the two-thousand-two-hundred-twenty-dollar difference as a service contract, makes one package removable, and changes the payment from five hundred ninety-nine to six hundred twenty-nine dollars.”                                                        |
| 1:58–2:22 | Show $0 unexplained, 93%, and the four revision groups.                                | “The arithmetic now reconciles at thirty-four thousand seven hundred ten dollars and Evidence Coverage rises to ninety-three percent. But TermsTrail does not call the service contract acceptable. APR and service-contract optionality are still missing, so Review required remains. Resolved, new, changed, and still-unresolved findings make the revision auditable.”                        |
| 2:22–2:47 | Open Evaluation, show the offline miss, recorded hero, and narrow v3 correction proof. | “The evaluation is inspectable: twenty offline synthetic fixtures reach one hundred percent structured validity and arithmetic, with one deliberate miss still visible. Separately, a recorded GPT-five-point-six hero passed every source and arithmetic gate. The broader live suite stopped on the next normalization miss, so TermsTrail discloses that limit instead of overstating results.” |
| 2:47–3:00 | End on the tagline and app.                                                            | “The principle is simple: AI interprets. Code calculates. The buyer decides. TermsTrail helps you follow every number to its source.”                                                                                                                                                                                                                                                              |

## Capture checklist

- Use a logged-out or fresh browser profile at 1440 × 1000 or 1920 × 1080.
- Start from a production build with `TERMS_TRAIL_LIVE_AI=0`; do not provide an
  API key.
- Confirm the fictional disclaimer and offline synthetic mode are visible.
- Record the exact path in the timeline without opening developer tools,
  notifications, personal tabs, or local file paths.
- Show the response loading announcement long enough to be legible.
- Keep the pointer still while reading metrics and source excerpts.
- Record clean audio, normalize volume, remove dead air, and export at 1440 ×
  1000 or 1080p.
- Verify the final edit is no longer than three minutes and contains no real
  buyer, dealership, vehicle, account, credential, or vendor data.
- Keep the visible “AI-generated OpenAI voice” disclosure adjacent to the
  embedded or uploaded video.
- Recheck public app, repository, Site, and video links in a logged-out browser
  only after publication is explicitly authorized.
