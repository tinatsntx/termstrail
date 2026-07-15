# TermsTrail

**Follow every number to its source.**

TermsTrail is an evidence-linked vehicle quote verification product for OpenAI
Build Week. It turns fragmented synthetic advertisements, messages, worksheets,
quotes, and later responses into one trail of what is documented, missing,
conditional, unexplained, or changed.

The governing principle is: **AI interprets. Code calculates. The buyer
decides.**

## Current build status

The reproducible application baseline is complete. Product capabilities are
tracked honestly in [`docs/BUILD_STATUS.md`](docs/BUILD_STATUS.md); evaluation
targets remain unmeasured until the corresponding suite is run.

## Local setup

Requirements: Node.js 24.12.0 and npm 11.6.2.

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`. No account or API key is required. Live AI is
disabled by default.

## Offline quality gate

```bash
npm run ci
```

This runs formatting, linting, strict TypeScript checks, unit tests, and a
production build without an OpenAI key or paid model call.

## Repository boundaries

- All public demonstration data is fictional and synthetic.
- Files are processed only in the active browser/session prototype; there is no
  user account or database.
- TermsTrail never sends a dealer message or makes a purchase, legal, lending,
  tax, fairness, or contract-safety determination.
- Live GPT-5.6 extraction is an explicit opt-in and is never used by CI.
- This is a new standalone project. No OTDZEN source, prompts, routes, schemas,
  components, data, or integrations are copied here.

See [`vision.md`](vision.md),
[`docs/PROJECT_CONTRACT.md`](docs/PROJECT_CONTRACT.md), and
[`docs/PROVENANCE.md`](docs/PROVENANCE.md) for the full contract.
