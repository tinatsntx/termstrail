"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { formatCurrency } from "@/domain/currency";
import type { EvidenceLink, Finding } from "@/domain/schema";
import type { CanonicalDemo } from "@/fixtures/canonical-demo";
import { TermsTrailBrand } from "@/components/termstrail-brand";

const STATUS_LABELS = {
  not_comparable_yet: "Not comparable yet",
  review_required: "Review required",
  comparable_as_documented: "Comparable as documented",
} as const;

const OFFLINE_BOUNDARY_STATES = {
  malformed_file: {
    title: "Malformed synthetic file rejected",
    detail:
      "The file signature did not match its declared type. The request stopped before transport, and no analysis was accepted.",
  },
  provider_refusal: {
    title: "Provider refusal",
    detail:
      "The interpreter declined the synthetic extraction. No partial output or finding was accepted; the offline sample remains available.",
  },
} as const;

type OfflineBoundaryState = keyof typeof OFFLINE_BOUNDARY_STATES;

function linksForFinding(finding: Finding): EvidenceLink[] {
  return finding.evidence.length > 0
    ? finding.evidence
    : finding.triggerEvidence;
}

function displaySignedCurrency(amountCents: number): string {
  if (amountCents === 0) return "$0";
  return amountCents < 0
    ? `−${formatCurrency(Math.abs(amountCents))}`
    : formatCurrency(amountCents);
}

export function TrailWorkspace({ demo }: { demo: CanonicalDemo }) {
  const [launched, setLaunched] = useState(false);
  const [responseAdded, setResponseAdded] = useState(false);
  const [responseLoading, setResponseLoading] = useState(false);
  const [evaluationOpen, setEvaluationOpen] = useState(false);
  const [boundaryState, setBoundaryState] =
    useState<OfflineBoundaryState | null>(null);
  const evaluationToggleRef = useRef<HTMLButtonElement>(null);
  const evaluationDrawerRef = useRef<HTMLElement>(null);
  const evaluationCloseRef = useRef<HTMLButtonElement>(null);
  const [selectedFinding, setSelectedFinding] = useState<Finding>(
    () =>
      demo.snapshot.findings.find(
        (finding) => finding.id === "finding-unexplained-total",
      ) ?? demo.snapshot.findings[0]!,
  );
  const [selectedSourceId, setSelectedSourceId] = useState(
    "source-demo-worksheet",
  );
  const [selectedLink, setSelectedLink] = useState<EvidenceLink | null>(
    () =>
      demo.snapshot.findings
        .find((finding) => finding.id === "finding-unexplained-total")
        ?.evidence.at(-1) ?? null,
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!evaluationOpen) return;

    const trigger =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : evaluationToggleRef.current;
    evaluationCloseRef.current?.focus();

    function handleDrawerKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setEvaluationOpen(false);
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = Array.from(
        evaluationDrawerRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", handleDrawerKeyDown);
    return () => {
      document.removeEventListener("keydown", handleDrawerKeyDown);
      trigger?.focus();
    };
  }, [evaluationOpen]);

  const activeSources = responseAdded ? demo.response.sources : demo.sources;
  const snapshot = responseAdded ? demo.response.snapshot : demo.snapshot;
  const clarificationDraft = responseAdded
    ? demo.response.clarificationDraft
    : demo.clarificationDraft;
  const selectedSource =
    activeSources.find((source) => source.id === selectedSourceId) ??
    activeSources[0]!;
  const sourceLines = useMemo(
    () => selectedSource.content.split("\n"),
    [selectedSource],
  );

  function selectFinding(finding: Finding) {
    setSelectedFinding(finding);
    const firstLink = linksForFinding(finding)[0];
    if (firstLink) {
      setSelectedSourceId(firstLink.sourceId);
      setSelectedLink(firstLink);
    } else {
      setSelectedLink(null);
    }
  }

  function selectEvidenceLink(link: EvidenceLink) {
    setSelectedSourceId(link.sourceId);
    setSelectedLink(link);
  }

  async function copyDraft() {
    await navigator.clipboard.writeText(clarificationDraft.message);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function addResponse() {
    setResponseLoading(true);
    await new Promise((resolve) => window.setTimeout(resolve, 750));

    const changedFinding = demo.response.snapshot.findings.find(
      (finding) => finding.id === "finding-changed-monthly-payment",
    )!;
    const newestLink = linksForFinding(changedFinding).at(-1)!;

    setResponseAdded(true);
    setSelectedFinding(changedFinding);
    setSelectedSourceId(demo.response.source.id);
    setSelectedLink(newestLink);
    setCopied(false);
    setResponseLoading(false);
  }

  function resetDemo() {
    const initialFinding =
      demo.snapshot.findings.find(
        (finding) => finding.id === "finding-unexplained-total",
      ) ?? demo.snapshot.findings[0]!;

    setLaunched(false);
    setResponseAdded(false);
    setResponseLoading(false);
    setEvaluationOpen(false);
    setBoundaryState(null);
    setSelectedFinding(initialFinding);
    setSelectedSourceId("source-demo-worksheet");
    setSelectedLink(linksForFinding(initialFinding).at(-1) ?? null);
    setCopied(false);
  }

  if (!launched) {
    return (
      <main className="landing-shell">
        <nav className="landing-nav" aria-label="TermsTrail">
          <a className="brand" href="#top" aria-label="TermsTrail home">
            <TermsTrailBrand />
          </a>
          <span className="mode-pill">
            <span aria-hidden="true" /> Offline synthetic mode
          </span>
        </nav>

        <section className="landing-hero" id="top" aria-labelledby="page-title">
          <div className="landing-copy">
            <p className="eyebrow">
              Evidence-linked vehicle quote verification
            </p>
            <h1 id="page-title">
              See what the deal says—and what it does not.
            </h1>
            <p className="lead">
              TermsTrail follows each material number back to a supplied source,
              recalculates the written quote, and prepares the next precise
              question without acting for the buyer.
            </p>
            <button
              className="launch-button"
              type="button"
              onClick={() => setLaunched(true)}
            >
              <span>Open the Ridgeway sample</span>
              <span aria-hidden="true">→</span>
            </button>
            <p className="launch-note">
              No login · No upload · No API key · Fictional data only
            </p>
            <Link className="lab-entry-link" href="/synthetic-lab">
              Open the private synthetic intake lab
              <span aria-hidden="true">↗</span>
            </Link>
          </div>

          <aside
            className="promise-card"
            aria-label="TermsTrail product contract"
          >
            <div className="promise-kicker">The product contract</div>
            <blockquote>
              “No guesses. Every material finding points back to its source.”
            </blockquote>
            <ol>
              <li>
                <span>01</span>
                AI interprets source material
              </li>
              <li>
                <span>02</span>
                Deterministic code calculates
              </li>
              <li>
                <span>03</span>
                The buyer decides what to do next
              </li>
            </ol>
          </aside>
        </section>

        <footer className="landing-footer">
          <span>OpenAI Build Week · Apps for Your Life</span>
          <span>Ridgeway Motors and Meridian LX are fictional.</span>
        </footer>
      </main>
    );
  }

  const unexplained = Math.abs(snapshot.calculation.unexplainedCents ?? 0);
  const revisionGroups = responseAdded
    ? [
        {
          label: "Resolved findings",
          ids: demo.response.revision.resolvedFindingIds,
          source: demo.snapshot.findings,
        },
        {
          label: "New findings",
          ids: demo.response.revision.newFindingIds,
          source: demo.response.snapshot.findings,
        },
        {
          label: "Changed findings",
          ids: demo.response.revision.changedFindingIds,
          source: demo.response.snapshot.findings,
        },
        {
          label: "Still unresolved findings",
          ids: demo.response.revision.stillUnresolvedFindingIds,
          source: demo.response.snapshot.findings,
        },
      ].map((group) => ({
        label: group.label,
        findings: group.ids.map((id) =>
          group.source.find((finding) => finding.id === id)!,
        ),
      }))
    : [];

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <button
            className="brand brand-button"
            type="button"
            aria-label="TermsTrail"
            onClick={resetDemo}
          >
            <TermsTrailBrand />
          </button>
          <span className="case-reference">{snapshot.reference}</span>
        </div>
        <div className="header-meta">
          <button
            className="evaluation-toggle"
            type="button"
            ref={evaluationToggleRef}
            aria-expanded={evaluationOpen}
            aria-controls="evaluation-drawer"
            onClick={() => setEvaluationOpen((open) => !open)}
          >
            Evaluation · {demo.evaluation.fixtureCount} fixtures
          </button>
          <span className="synthetic-badge">Synthetic demonstration</span>
          <span className="mode-pill compact">
            <span aria-hidden="true" /> Mock provider
          </span>
        </div>
      </header>

      <section className="case-banner" aria-labelledby="case-title">
        <div>
          <p className="eyebrow">
            {responseAdded ? "Revised quote review" : "Initial quote review"}
          </p>
          <h1 id="case-title">{snapshot.vehicle}</h1>
          <p>
            {snapshot.dealer} · Prepared for {snapshot.buyer}
          </p>
        </div>
        <div className="trail-legend" aria-label="Evidence trail legend">
          <span>{activeSources.length} sources</span>
          <span>{snapshot.evidenceClaims.length} claims</span>
          <span>Deterministic result</span>
        </div>
      </section>

      <div className="workspace-grid">
        <aside className="panel sources-panel" aria-labelledby="sources-title">
          <div className="panel-heading">
            <div>
              <span className="panel-index">01</span>
              <h2 id="sources-title">Sources</h2>
            </div>
            <span>{activeSources.length}</span>
          </div>

          <div
            className="source-tabs"
            role="group"
            aria-label="Synthetic sources"
          >
            {activeSources.map((source) => (
              <button
                className={
                  source.id === selectedSource.id
                    ? "source-tab selected"
                    : "source-tab"
                }
                key={source.id}
                type="button"
                onClick={() => {
                  setSelectedSourceId(source.id);
                  setSelectedLink(null);
                }}
                aria-pressed={source.id === selectedSource.id}
              >
                <span className={`file-icon ${source.kind}`}>
                  {source.kind.slice(0, 3)}
                </span>
                <span>
                  <strong>{source.name}</strong>
                  <small>{source.locatorLabel}</small>
                </span>
              </button>
            ))}
          </div>

          <div
            className="source-preview"
            aria-label="Source preview"
            aria-live="polite"
          >
            <div className="preview-toolbar">
              <span>{selectedSource.locatorLabel}</span>
              <span>Fictional</span>
            </div>
            <div className="document-page">
              {sourceLines.map((line, index) => {
                const selected =
                  selectedLink?.sourceId === selectedSource.id &&
                  line === selectedLink.excerpt;
                return (
                  <div
                    className={selected ? "source-line active" : "source-line"}
                    key={`${line}-${index}`}
                  >
                    <span className="line-number">{index + 1}</span>
                    <span>{selected ? <mark>{line}</mark> : line}</span>
                  </div>
                );
              })}
            </div>
          </div>
          {selectedLink?.sourceId === selectedSource.id ? (
            <div className="source-focus">
              <span>
                {selectedFinding.category === "missing"
                  ? "Related source"
                  : "Evidence"}
              </span>
              <strong>{selectedLink.locator.label}</strong>
              {selectedFinding.category === "missing" ? (
                <small>
                  This excerpt triggers the check; it is not positive evidence
                  for the absent term.
                </small>
              ) : null}
            </div>
          ) : null}
        </aside>

        <section className="panel trail-panel" aria-labelledby="trail-title">
          <div className="panel-heading">
            <div>
              <span className="panel-index">02</span>
              <h2 id="trail-title">Evidence trail</h2>
            </div>
            <span>{responseAdded ? "Revision 2" : "Initial"}</span>
          </div>

          <section
            className="calculation-card"
            aria-labelledby="calculation-title"
          >
            <div className="section-label" id="calculation-title">
              Supported calculation
            </div>
            <div className="calculation-lines">
              {snapshot.calculation.components.map((component) => (
                <div key={component.claimId}>
                  <span>{component.label}</span>
                  <strong>
                    {displaySignedCurrency(component.signedAmountCents)}
                  </strong>
                </div>
              ))}
              <div className="calculation-total">
                <span>Calculated from supported items</span>
                <strong>
                  {formatCurrency(snapshot.calculation.calculatedTotalCents)}
                </strong>
              </div>
              <div>
                <span>Stated out-the-door total</span>
                <strong>
                  {snapshot.calculation.statedTotalCents === null
                    ? "Not stated"
                    : formatCurrency(snapshot.calculation.statedTotalCents)}
                </strong>
              </div>
              <div
                className={
                  unexplained === 0
                    ? "calculation-gap reconciled"
                    : "calculation-gap"
                }
              >
                <span>Unexplained difference</span>
                <strong>{formatCurrency(unexplained)}</strong>
              </div>
            </div>
            <p>
              Tax is displayed as documented; TermsTrail does not independently
              calculate a tax rate.
            </p>
          </section>

          {responseAdded ? (
            <section className="revision-card" aria-label="Revision 2 changes">
              <div className="section-heading-row">
                <h3>What changed with the response</h3>
                <span>Earlier evidence preserved</span>
              </div>
              <div className="revision-groups">
                {revisionGroups.map((group) => (
                  <div
                    className="revision-group"
                    role="group"
                    aria-label={group.label}
                    key={group.label}
                  >
                    <strong>{group.label}</strong>
                    {group.findings.map((finding) => (
                      <button
                        type="button"
                        key={finding.id}
                        onClick={() => selectFinding(finding)}
                      >
                        <span
                          className={`category-dot ${finding.category}`}
                          aria-hidden="true"
                        />
                        <span>{finding.title}</span>
                        <span aria-hidden="true">↗</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section
            className="findings-section"
            aria-labelledby="findings-title"
          >
            <div className="section-heading-row">
              <h3 id="findings-title">Material findings</h3>
              <span>Select one to follow its source</span>
            </div>
            <div className="finding-list">
              {snapshot.findings
                .filter(
                  (finding) => finding.id !== "finding-documented-vehicle",
                )
                .map((finding) => (
                  <button
                    className={
                      finding.id === selectedFinding.id
                        ? "finding-row selected"
                        : "finding-row"
                    }
                    key={finding.id}
                    type="button"
                    onClick={() => selectFinding(finding)}
                    aria-pressed={finding.id === selectedFinding.id}
                  >
                    <span
                      className={`category-dot ${finding.category}`}
                      aria-hidden="true"
                    />
                    <span className="finding-copy">
                      <small>{finding.category}</small>
                      <strong>{finding.title}</strong>
                    </span>
                    <span aria-hidden="true">↗</span>
                  </button>
                ))}
            </div>
          </section>
        </section>

        <aside className="panel result-panel" aria-labelledby="result-title">
          <div className="panel-heading">
            <div>
              <span className="panel-index">03</span>
              <h2 id="result-title">Current state</h2>
            </div>
            <span>Rule-based</span>
          </div>

          <section className="result-summary" aria-label="Current trail result">
            <span className="status-chip">
              {STATUS_LABELS[snapshot.status]}
            </span>
            <div className="coverage-number" aria-label="Evidence Coverage">
              <strong>{snapshot.coverage.score}%</strong>
              <span>Evidence Coverage</span>
            </div>
            <div className="summary-metrics">
              <div aria-label="Unexplained amount">
                <strong>{formatCurrency(unexplained)}</strong>
                <span>unexplained</span>
              </div>
              <div aria-label="Unresolved conditions">
                <strong>{snapshot.unresolvedConditionCount}</strong>
                <span>unresolved conditions</span>
              </div>
            </div>
            <p>{snapshot.statusReason}</p>
          </section>

          <details className="coverage-details">
            <summary>
              How the {snapshot.coverage.score} points are earned
            </summary>
            <div className="coverage-list">
              {snapshot.coverage.areas.map((area) => (
                <div key={area.key}>
                  <div>
                    <span>{area.label}</span>
                    <strong>
                      {area.awarded}/{area.weight}
                    </strong>
                  </div>
                  <span className="coverage-track">
                    <span
                      style={{
                        width: `${(area.awarded / area.weight) * 100}%`,
                      }}
                    />
                  </span>
                </div>
              ))}
            </div>
          </details>

          <section className="selected-finding" aria-live="polite">
            <div className="selected-label">
              <span
                className={`category-dot ${selectedFinding.category}`}
                aria-hidden="true"
              />
              {selectedFinding.category}
            </div>
            <h3>{selectedFinding.title}</h3>
            <p>{selectedFinding.detail}</p>
            {selectedFinding.missingReason ? (
              <p className="missing-note">
                Absent after checking all{" "}
                {selectedFinding.searchedSourceIds?.length ??
                  activeSources.length}{" "}
                supplied sources.
              </p>
            ) : null}
            <div className="evidence-link-list">
              {linksForFinding(selectedFinding).map((link) => (
                <button
                  key={`${selectedFinding.id}-${link.claimId}`}
                  type="button"
                  onClick={() => selectEvidenceLink(link)}
                >
                  <span>
                    {selectedFinding.category === "missing"
                      ? "Related claim"
                      : "Source evidence"}
                  </span>
                  <strong>{link.locator.label}</strong>
                </button>
              ))}
            </div>
          </section>

          <section className="draft-card" aria-labelledby="draft-title">
            <div className="section-heading-row">
              <h3 id="draft-title">Next clarification</h3>
              <span>Never sent automatically</span>
            </div>
            <pre tabIndex={0} aria-label="Clarification draft">
              {clarificationDraft.message}
            </pre>
            <button className="copy-button" type="button" onClick={copyDraft}>
              {copied ? "Copied" : "Copy clarification request"}
            </button>
          </section>

          <section
            className={responseAdded ? "response-card added" : "response-card"}
            aria-label="Fictional dealer response"
          >
            <div className="section-heading-row">
              <h3>Fictional dealer response</h3>
              <span>
                {responseAdded
                  ? "Added"
                  : responseLoading
                    ? "Adding"
                    : "Ready to review"}
              </span>
            </div>
            <p>
              It identifies the $2,220 as a service contract, makes the
              protection package removable, and revises the payment to $629 for
              72 months. APR and service-contract optionality remain unstated.
            </p>
            {responseAdded ? (
              <div className="response-status" role="status">
                Response added · Trail recalculated
              </div>
            ) : (
              <button
                className="add-response-button"
                type="button"
                onClick={addResponse}
                disabled={responseLoading}
                aria-busy={responseLoading}
              >
                {responseLoading
                  ? "Adding response…"
                  : "Add fictional dealer response"}
              </button>
            )}
            {responseLoading ? (
              <div className="response-status loading" role="status">
                Adding response · Recalculating trail
              </div>
            ) : null}
          </section>
        </aside>
      </div>

      <footer className="app-footer">
        <span>AI interprets. Code calculates. The buyer decides.</span>
        <span>
          TermsTrail does not provide legal, financial, lending, tax, or
          contract advice.
        </span>
      </footer>

      {evaluationOpen ? (
        <aside
          className="evaluation-drawer"
          id="evaluation-drawer"
          ref={evaluationDrawerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="evaluation-title"
        >
          <div className="evaluation-drawer-header">
            <div>
              <p className="eyebrow">Measured offline evaluation</p>
              <h2 id="evaluation-title">
                {demo.evaluation.fixtureCount} synthetic fixtures
              </h2>
            </div>
            <button
              type="button"
              ref={evaluationCloseRef}
              aria-label="Close evaluation"
              onClick={() => setEvaluationOpen(false)}
            >
              ×
            </button>
          </div>

          <p className="evaluation-intro">
            Committed ground truth, mock-provider outputs, and deterministic
            reconciliation measured on {demo.evaluation.measuredAt.slice(0, 10)}
            . No paid call is part of these results.
          </p>

          <div className="evaluation-metrics" aria-label="Evaluation metrics">
            {demo.evaluation.metrics.map((metric) => (
              <div key={metric.label}>
                <strong>{metric.percent}%</strong>
                <span>{metric.label}</span>
                <small>
                  {metric.numerator}/{metric.denominator} · target{" "}
                  {metric.target}
                </small>
              </div>
            ))}
          </div>

          <section className="evaluation-section">
            <div className="section-heading-row">
              <h3>Known failure</h3>
              <span>{demo.evaluation.knownFailures.length} reported</span>
            </div>
            <p>{demo.evaluation.knownFailures[0]}</p>
          </section>

          <section className="evaluation-section">
            <div className="section-heading-row">
              <h3>Hardened states</h3>
              <span>Test-backed</span>
            </div>
            <ul className="hardening-list">
              <li>
                <strong>Loading</strong>
                <span>
                  Response input announces progress and blocks duplicates.
                </span>
              </li>
              <li>
                <strong>Malformed file</strong>
                <span>
                  Signature, size, and page checks reject before transport.
                </span>
                <button
                  type="button"
                  aria-pressed={boundaryState === "malformed_file"}
                  onClick={() => setBoundaryState("malformed_file")}
                >
                  Run offline malformed-file state
                </button>
              </li>
              <li>
                <strong>Provider refusal</strong>
                <span>
                  No finding is fabricated; a structured safe error returns.
                </span>
                <button
                  type="button"
                  aria-pressed={boundaryState === "provider_refusal"}
                  onClick={() => setBoundaryState("provider_refusal")}
                >
                  Run offline refusal state
                </button>
              </li>
            </ul>
            {boundaryState ? (
              <div
                className="boundary-state-result"
                role="alert"
                aria-live="assertive"
              >
                <strong>{OFFLINE_BOUNDARY_STATES[boundaryState].title}</strong>
                <span>{OFFLINE_BOUNDARY_STATES[boundaryState].detail}</span>
                <small>
                  Judge-facing offline state · zero live-route requests
                </small>
              </div>
            ) : (
              <p className="boundary-state-note">
                Run either offline control to exercise the fail-closed UI
                without uploading a file or calling a provider.
              </p>
            )}
          </section>

          <section className="evaluation-section">
            <div className="section-heading-row">
              <h3>Scope limits</h3>
              <span>Published with results</span>
            </div>
            <ul>
              {demo.evaluation.limitations.slice(0, 3).map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
          </section>

          <div className="live-evaluation-state">
            <strong>
              Recorded GPT-5.6 hero passed
              {demo.evaluation.recordedLiveQualification.v3CorrectionCheck
                ? " · v3 correction verified"
                : ""}
            </strong>
            {demo.evaluation.recordedLiveQualification.v3CorrectionCheck ? (
              <span>
                The original three-request live mission stopped on the first
                additional-case failure. A separate one-fixture v3 correction
                later passed as protected request{" "}
                {
                  demo.evaluation.recordedLiveQualification.v3CorrectionCheck
                    .requestNumber
                }
                ; the broader suite was not resumed. This card replays saved
                evidence and makes no API request.
              </span>
            ) : (
              <span>
                A bounded live mission used{" "}
                {demo.evaluation.recordedLiveQualification.requestCount}{" "}
                synthetic requests, then stopped on the first additional-case
                failure. This card replays saved evidence; opening it makes no
                API request.
              </span>
            )}
            <details>
              <summary>Inspect recorded hero proof</summary>
              <ul>
                <li>
                  {demo.evaluation.recordedLiveQualification.hero.model} ·{" "}
                  {demo.evaluation.recordedLiveQualification.hero.claimCount}{" "}
                  source-linked claims ·{" "}
                  {demo.evaluation.recordedLiveQualification.hero.gateCount}{" "}
                  gates passed
                </li>
                <li>
                  Code found{" "}
                  {formatCurrency(
                    demo.evaluation.recordedLiveQualification.hero
                      .unexplainedCents,
                  )}{" "}
                  unexplained; recorded hero estimate{" "}
                  {`$${demo.evaluation.recordedLiveQualification.hero.estimatedCostUsd.toFixed(8)}`}
                  .
                </li>
                <li>
                  Historical suite stop:{" "}
                  {demo.evaluation.recordedLiveQualification.additionalFailure}
                </li>
                {demo.evaluation.recordedLiveQualification.v3CorrectionCheck ? (
                  <li>
                    Narrow v3 correction:{" "}
                    {
                      demo.evaluation.recordedLiveQualification
                        .v3CorrectionCheck.fixtureId
                    }{" "}
                    passed on request{" "}
                    {
                      demo.evaluation.recordedLiveQualification
                        .v3CorrectionCheck.requestNumber
                    }
                    ; no broader live evaluation resumed.
                  </li>
                ) : null}
              </ul>
            </details>
          </div>

          <a className="evaluation-report-link" href="/evaluation-results.json">
            Open machine-readable results
          </a>
        </aside>
      ) : null}
    </main>
  );
}
