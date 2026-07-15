# TermsTrail Vision

## Product identity

**Name:** TermsTrail  
**Tagline:** Follow every number to its source.  
**Hero statement:** See what the deal says—and what it does not.  
**Category:** Apps for Your Life  
**Build Week product:** Evidence-linked vehicle quote verification

## Vision

**Every person can verify the terms of a major purchase before committing to it.**

TermsTrail begins with vehicle purchases, where an advertisement, dealer message, worksheet, rebate condition, monthly-payment claim, and later response may each reveal only part of the transaction. The long-term idea is broader: any important purchase whose terms are fragmented across documents and conversations should be understandable as one evidence-linked trail.

## Mission

**Turn fragmented seller claims and purchase documents into an evidence-linked trail that shows what is documented, missing, conditional, unexplained, or changed—then help the buyer ask the next precise question without acting on the buyer's behalf.**

## Brand promise

**No guesses. Every material finding points back to its source.**

## Product principle

**AI interprets. Code calculates. The buyer decides.**

## The user problem

Vehicle buyers are often given incomplete or inconsistent information across several sources:

- an advertised price with fine print;
- a text or email that confirms only part of the offer;
- a monthly payment without APR, term, or down payment;
- a worksheet with fees, add-ons, taxes, rebates, and a stated total;
- a later explanation that changes or adds conditions.

The buyer is left to determine which terms are written, which are conditional, whether the arithmetic reconciles, what is still absent, and whether anything changed. TermsTrail makes that evidence trail explicit.

## Core product statement

> Upload a dealer advertisement, screenshot, message, worksheet, or quote. TermsTrail identifies what is documented, missing, conditional, unexplained, or changed, recalculates the numbers, links each finding to its source, and prepares the next exact clarification request.

## Core user outcome

A buyer should be able to answer five questions in less than three minutes:

1. What is actually documented?
2. What important information is missing?
3. Which prices, discounts, or payments depend on undisclosed or unresolved conditions?
4. Does the stated total match the itemized numbers?
5. What changed after the dealer responded?

## The Build Week product loop

```text
Dealer source
      ↓
Structured evidence extraction
      ↓
Deterministic reconciliation
      ↓
Documented / Missing / Conditional / Unexplained / Changed
      ↓
Evidence Coverage and status
      ↓
Precise clarification request
      ↓
Dealer response added
      ↓
Updated trail: resolved / new / changed / still unresolved
```

## Finding categories

### Documented

A value or term explicitly supported by an uploaded or pasted source.

### Missing

Information required to understand or compare the offer but absent from the supplied material.

### Conditional

A price, discount, payment, or other term that depends on financing, trade-in, loyalty, military status, residency, credit, or another qualification.

### Unexplained

A deterministic difference between the stated total and the supported itemized amounts.

### Changed

A value or term that differs from an earlier source or revision.

Every material finding must include a source identifier, page or image reference when available, a short excerpt, and an explicit confidence or unresolved state.

## Evidence Coverage

Evidence Coverage is a deterministic completeness measurement, not an AI opinion, certification, or fairness score.

| Area | Weight |
|---|---:|
| Vehicle identity or stock reference | 10 |
| Selling price | 15 |
| Dealer fees and dealer-installed products | 20 |
| Tax, title, registration, and government charges | 15 |
| Incentives and eligibility conditions | 15 |
| Stated out-the-door total and arithmetic reconciliation | 15 |
| Financing, trade-in, and cash-price separation | 10 |
| **Total** | **100** |

A high numerical score cannot override a critical missing term or discrepancy.

## Statuses and hard gates

### Not comparable yet

Critical terms are missing or unresolved. Examples include no written selling price, no stated out-the-door total, unitemized mandatory fees, unresolved incentive eligibility, trade-in mixed into the purchase price, or financing assumptions required but not disclosed.

### Review required

A material arithmetic discrepancy, contradiction, changed term, or unsupported amount exists.

### Comparable as documented

Required information is present, important conditions are stated, and the supported arithmetic reconciles. This status does not mean the transaction is fair, advisable, legal, or safe to sign.

## Trust and safety boundaries

TermsTrail must never present itself as legal, lending, tax, financial, or contract advice. It must never label a deal as fair, good, fraudulent, legal, illegal, safe to sign, or the best price.

TermsTrail may:

- identify what a source states;
- calculate supported totals;
- surface missing or conditional terms;
- show differences between revisions;
- draft questions for the buyer to copy.

TermsTrail must not:

- contact a dealer automatically;
- submit a credit application;
- process payments;
- make a purchase decision;
- approve a contract;
- use real customer documents in the public demonstration;
- retain uploaded files beyond the active session in the Build Week prototype.

## AI and deterministic-code boundary

### GPT-5.6 interprets

GPT-5.6 is responsible for:

- reading visually inconsistent PDFs, images, screenshots, and pasted messages;
- associating amounts with semantic concepts;
- distinguishing prices, totals, rebates, fees, add-ons, payments, and conditions;
- identifying ambiguous or incomplete statements;
- producing schema-valid evidence claims with source references;
- supplying concise clarification points tied to unresolved findings.

### Deterministic TypeScript verifies

Application code is responsible for:

- currency normalization;
- itemized arithmetic;
- unexplained-dollar calculations;
- Evidence Coverage;
- hard-gate statuses;
- evidence-reference validation;
- revision comparison;
- preventing unsupported conclusions;
- assembling the final buyer-controlled clarification request.

The application must never trust model-generated arithmetic when it can calculate the result directly.

## Judge-facing experience

The main experience is one coherent workspace, not a dashboard suite.

### Sources

Advertisement, screenshot, message, worksheet, quote, or later response, with visible page or image context.

### Evidence trail

Normalized claims, source excerpts, revision history, and resolved versus unresolved findings.

### Current state

A concise result such as:

```text
REVIEW REQUIRED
82% evidence coverage
$2,220 unexplained
3 unresolved conditions
```

The user can select a finding, inspect its source, review the deterministic calculation, and copy the next clarification request.

## Build Week demonstration scenario

The canonical synthetic case uses fictional parties only:

- **Dealer:** Ridgeway Motors
- **Vehicle:** 2026 Meridian LX
- **Reference:** DEMO-VEHICLE-001
- **Buyer:** Jordan Sample

The initial sources produce an 82% Evidence Coverage result, a $2,220 arithmetic difference, and unresolved financing and add-on conditions. A later synthetic dealer response explains the $2,220 as an unitemized service contract, confirms that one package is removable, discloses payment assumptions, and leaves APR and service-contract optionality unresolved.

The decisive product moment is that the amount becomes explained without being presented as acceptable. TermsTrail preserves that distinction.

## Non-negotiable Build Week scope

1. One-click synthetic sample with no login.
2. PDF, image, and pasted-text intake.
3. GPT-5.6 Structured Output extraction with evidence references.
4. Deterministic reconciliation, Evidence Coverage, and hard gates.
5. Evidence-linked result screen.
6. Copyable clarification request that is never sent automatically.
7. Dealer-response revision that shows resolved, new, changed, and still-unresolved findings.
8. Offline deterministic tests and a measured synthetic evaluation set.
9. A public working demonstration, concise README, three-minute video, and judge-facing ChatGPT Site.

## Explicit non-goals for Build Week

Do not build:

- a dealership marketplace or vehicle search;
- dealer discovery or inventory scraping;
- market-value estimates;
- user accounts or authentication;
- payments or subscriptions;
- a persistent database;
- email, SMS, voice, or dealer outreach;
- financing applications or credit checks;
- trade-in valuation;
- a state-by-state tax engine;
- contract or legal analysis;
- OTDZEN integrations;
- an operator dashboard or analytics suite;
- a native mobile application;
- production use of real customer documents.

## Provenance and separation from OTDZEN

TermsTrail is a new standalone OpenAI Build Week project. OTDZEN is a pre-existing private business and application. No OTDZEN source files, prompts, routes, schemas, migrations, interface components, copy, branding, customer data, or production integrations may be copied into TermsTrail.

Prior OTDZEN experience may inform only general engineering principles:

- structured model outputs;
- deterministic arithmetic;
- evidence-linked findings;
- explicit uncertainty;
- draft-first, user-controlled actions.

All TermsTrail implementation, fixtures, tests, interfaces, evaluation materials, and public assets must be newly created and timestamped in the TermsTrail repository during Build Week.

## Cost discipline

The project must be useful and testable before any paid model call is made.

- Use a provider adapter with mock and live OpenAI modes.
- Keep live AI disabled by default.
- Cache extraction results by source hash, schema version, prompt version, and model identifier.
- Reuse unchanged source analyses; adding a dealer response should analyze only the new source.
- Never call the live model from CI.
- Develop deterministic logic, UI, fixtures, and tests entirely offline.
- Run a small live smoke set only when explicitly enabled.
- Run the full live evaluation only when the vertical slice is stable and again only when a material extraction change justifies it.
- Record model, usage, source hash, and run purpose for every live call.
- Avoid model calls for arithmetic, scoring, synthetic copy, or routine formatting.

## Definition of done

TermsTrail is ready to submit when:

- a judge can launch the synthetic sample without an account;
- initial analysis completes reliably;
- every material finding has a resolvable source reference;
- deterministic code displays both the stated and calculated totals;
- Evidence Coverage is reproducible from explicit rules;
- a later response updates the trail;
- no message is sent and no consequential action is automatic;
- the product makes no legal, fairness, or contract-safety determination;
- synthetic fixtures and actual evaluation results are published;
- the README documents Codex, GPT-5.6, architecture, limits, setup, and provenance;
- the app, repository, ChatGPT Site, video, and submission links work from a logged-out browser;
- the primary Codex `/feedback` session ID is recorded.

## Future horizon

After Build Week, the same evidence-trail model could support other high-stakes purchases whose terms are scattered across advertisements, proposals, messages, estimates, and contracts. The architecture should permit that future without broadening the competition build beyond vehicle quotes.
