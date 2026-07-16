# Provenance

TermsTrail was created as a new standalone project on 2026-07-15 for OpenAI
Build Week. Its application code, schemas, prompts, fixtures, tests, interface,
evaluation materials, and submission assets are authored within this repository.

No OTDZEN source files, prompts, routes, schemas, migrations, interface
components, copy, branding, customer data, or production integrations are
opened, imported, or copied. General engineering principles such as structured
outputs, deterministic arithmetic, evidence links, explicit uncertainty, and
user-controlled drafts are not proprietary implementation.

The product contract comes from the repository copies of `vision.md` and
`MASTER_GOAL_PROMPT.md`. Demonstration parties, vehicles, references, documents,
and amounts are fictional and synthetic.

The judge-facing companion Site is maintained as a separate, unpublished local
workspace supplied for the Build Week design. This product repository remains
the source of truth: the Site synchronization step verifies a clean product
commit and copies only approved synthetic assets plus hash-linked proof. The
Site receives its own local versioned baseline only after that final sync; it is
not a substitute for product-repository provenance and has not been published.

Dependency provenance is recorded in `package.json` and the committed npm
lockfile. No open-source license is added without the owner's instruction.

The live adapter follows the official OpenAI documentation for the Responses
API, Structured Outputs, file inputs, image inputs, and the GPT-5.6 model
family:

- <https://developers.openai.com/api/docs/guides/structured-outputs>
- <https://developers.openai.com/api/docs/guides/file-inputs>
- <https://developers.openai.com/api/docs/guides/images-vision>
- <https://developers.openai.com/api/docs/models/gpt-5.6-sol>

The private demo narration follows the official OpenAI text-to-speech guide and
uses the pinned `gpt-4o-mini-tts-2025-12-15` snapshot with the `marin` voice.
The release-candidate Site copy explicitly identifies the voice as AI-generated:

- <https://developers.openai.com/api/docs/guides/text-to-speech>
- <https://developers.openai.com/api/docs/models/gpt-4o-mini-tts>

Exact secret-free provider request evidence is committed in
`evals/live/provenance/`. The GPT v2 contract records the exact instructions,
Structured Output schema, fixed request fields, source/fixture hashes, ordered
26-file code fingerprint, and stable hashes for recorded requests 2 and 3. Eight
LF-normalized snapshots preserve only the historical v2 files that later
changed; tests reconstruct the original
`07ef6548bbee05e034524d16cc7f538bc0e826d1edea1540ca07395293becd4e` aggregate
without consulting a chat transcript.

The Speech contract records the exact 2,334-character narration, instructions,
model, voice, format, speed, retry/timeout controls, and saved-response hash.
The current narration table reproduces the exact provider input. Historical
full-document and request-script hashes are explicitly labeled as anchors
because their complete historical byte streams are not tracked. The raw WAV is
retained only in ignored local state; CI authenticates the request contract and
manifest linkage, not the provider's raw response bytes.

The GPT v3 correction contract records the complete 12,151-byte Responses
request, both builder-order and canonical hashes, the exact synthetic source and
Structured Output schema hashes, one-call/no-retry controls, the 512-token
output ceiling, conservative $0.09450375 reservation, and the exact code
fingerprint required before the one-time lock could be created. The dry-run and
deterministic tests rebuild and verify every one of those values without
contacting OpenAI. The independently reviewed contract SHA-256 is
`0ca3cbbe522f03f0af39d7b013a132d5adb68ea754b102e93df414d004e42570`, with code
fingerprint `f88ee81bf5ee8dee82a72bd07ecc5da31155fe887486e2abf97d867caf6e5ae8`.

That exact contract was exercised once on 2026-07-16. The sanitized
`evals/live/v3-correction-result.json` has SHA-256
`7772a52e20212663948020f8174be9c1388198346886ecb58c57037e2c99a418`; it records
one request, the returned `gpt-5.6-sol` snapshot, reported usage, $0.01952000
estimated cost, and six passed gates without a credential or provider response
identifier. The ignored one-time lock and run log bind the materialized record
to the reviewed request while preventing a second run. The broader suite was not
resumed.

`pdfjs-dist` is used only to count and validate PDF pages before a request; it
does not extract claims or replace the evidence model.
