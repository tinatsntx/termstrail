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

Dependency provenance is recorded in `package.json` and the committed npm
lockfile. No open-source license is added without the owner's instruction.

The live adapter follows the official OpenAI documentation for the Responses
API, Structured Outputs, file inputs, image inputs, and the GPT-5.6 model
family:

- <https://developers.openai.com/api/docs/guides/structured-outputs>
- <https://developers.openai.com/api/docs/guides/file-inputs>
- <https://developers.openai.com/api/docs/guides/images-vision>
- <https://developers.openai.com/api/docs/models/gpt-5.6-sol>

`pdfjs-dist` is used only to count and validate PDF pages before a request; it
does not extract claims or replace the evidence model.
