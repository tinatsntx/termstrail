"use client";

import { useRef, useState } from "react";
import Link from "next/link";

import { formatCurrency } from "@/domain/currency";
import type {
  ClarificationDraft,
  DealSnapshot,
  SourceDocument,
  TrailRevision,
} from "@/domain/schema";
import { TermsTrailBrand } from "@/components/termstrail-brand";

const CONFIRMATION = "I_CONFIRM_SYNTHETIC_ONLY";

type IntakeKind = "pdf" | "image" | "text" | "response";

interface DraftSource {
  id: string;
  kind: IntakeKind;
  name: string;
  locatorLabel: string;
  content?: string;
  file?: File;
}

interface LiveTrailSuccess {
  ok: true;
  trailId: string;
  sources: SourceDocument[];
  sourceRuns: Array<{
    sourceId: string;
    cacheHit: boolean;
    liveCallMade: boolean;
    estimatedCostUsd?: number;
  }>;
  snapshot: DealSnapshot;
  clarificationDraft: ClarificationDraft;
  previousSnapshot?: DealSnapshot;
  revision?: TrailRevision;
  budget: {
    callsMade: number;
    maxCalls: number;
    estimatedSpentUsd: number;
    maxUsd?: number;
  };
}

interface LiveTrailFailure {
  ok: false;
  error: { code: string; message: string };
}

function sourceKindLabel(kind: IntakeKind) {
  if (kind === "pdf") return "PDF worksheet";
  if (kind === "image") return "JPEG or PNG screenshot";
  if (kind === "response") return "Later pasted response";
  return "Pasted message or email";
}

export function SyntheticIntakeLab() {
  const sourceCounter = useRef(1);
  const [metadata, setMetadata] = useState({
    dealer: "Fictional North Loop Motors",
    buyer: "Jordan Sample",
    vehicle: "2026 Example Touring",
    reference: "SYNTHETIC-LAB-001",
  });
  const [sources, setSources] = useState<DraftSource[]>([]);
  const [kind, setKind] = useState<IntakeKind>("text");
  const [content, setContent] = useState(
    "SYNTHETIC DEMONSTRATION — NOT A REAL OFFER\nPaste fictional quote terms here.",
  );
  const [file, setFile] = useState<File>();
  const [fileInputKey, setFileInputKey] = useState(0);
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<LiveTrailFailure["error"]>();
  const [result, setResult] = useState<LiveTrailSuccess>();
  const [copied, setCopied] = useState(false);

  const responseAlreadyAdded = sources.some(
    (source) => source.kind === "response",
  );
  const canAdd =
    sources.length < 4 &&
    !responseAlreadyAdded &&
    (kind === "text" || kind === "response" ? content.trim() !== "" : !!file) &&
    (kind !== "response" || sources.length > 0);

  function updateMetadata(field: keyof typeof metadata, value: string) {
    setMetadata((current) => ({ ...current, [field]: value }));
    setResult(undefined);
  }

  function addSource() {
    if (!canAdd) return;
    const number = sourceCounter.current++;
    const id = `source-lab-${number}`;
    const isText = kind === "text" || kind === "response";
    const selected: DraftSource = {
      id,
      kind,
      name: isText
        ? kind === "response"
          ? `fictional-response-${number}.txt`
          : `fictional-message-${number}.txt`
        : file!.name,
      locatorLabel:
        kind === "pdf"
          ? "PDF page"
          : kind === "image"
            ? "Image"
            : kind === "response"
              ? "Later response"
              : "Pasted text",
      content: isText ? content.trim() : undefined,
      file: isText ? undefined : file,
    };
    setSources((current) => [...current, selected]);
    setResult(undefined);
    setError(undefined);
    setFile(undefined);
    setFileInputKey((value) => value + 1);
    setContent(
      kind === "response"
        ? "SYNTHETIC DEMONSTRATION — NOT A REAL OFFER"
        : "SYNTHETIC DEMONSTRATION — NOT A REAL OFFER\nPaste the next fictional source here.",
    );
  }

  function removeSource(id: string) {
    setSources((current) => current.filter((source) => source.id !== id));
    setResult(undefined);
    setError(undefined);
  }

  async function analyze() {
    setRunning(true);
    setError(undefined);
    setResult(undefined);
    setCopied(false);

    try {
      const form = new FormData();
      const declarations = sources.map((source) => {
        const fileField = `file-${source.id}`;
        if (source.file) form.set(fileField, source.file);
        return {
          id: source.id,
          kind: source.kind,
          name: source.name,
          locatorLabel: source.locatorLabel,
          content: source.content,
          fileField: source.file ? fileField : undefined,
        };
      });
      form.set(
        "manifest",
        JSON.stringify({
          version: "1",
          trailId: "private-synthetic-lab",
          synthetic: true,
          syntheticAuthorization: CONFIRMATION,
          purpose: "private synthetic intake lab",
          metadata,
          sources: declarations,
        }),
      );

      const response = await fetch("/api/live-trail", {
        method: "POST",
        body: form,
      });
      const body = (await response.json()) as
        LiveTrailSuccess | LiveTrailFailure;
      if (!response.ok || !body.ok) {
        const failure = body as LiveTrailFailure;
        setError(
          failure.error ?? {
            code: "request_failed",
            message: "The synthetic trail could not be analyzed.",
          },
        );
        return;
      }
      setResult(body);
    } catch {
      setError({
        code: "request_failed",
        message:
          "The local synthetic intake request failed before any result was accepted.",
      });
    } finally {
      setRunning(false);
    }
  }

  async function copyClarification() {
    if (!result) return;
    await navigator.clipboard.writeText(result.clarificationDraft.message);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const statusLabel = result?.snapshot.status
    .replaceAll("_", " ")
    .replace(/^./, (character) => character.toUpperCase());

  return (
    <main className="lab-shell">
      <header className="lab-header">
        <Link className="brand" href="/" aria-label="TermsTrail home">
          <TermsTrailBrand />
        </Link>
        <div>
          <span className="synthetic-badge">Private synthetic lab</span>
          <Link href="/">Return to sample</Link>
        </div>
      </header>

      <section className="lab-hero" aria-labelledby="lab-title">
        <div>
          <p className="eyebrow">Guarded source intake</p>
          <h1 id="lab-title">Test the trail with fictional documents.</h1>
          <p>
            Assemble up to four synthetic PDF, image, pasted-message, and later
            response sources. The server validates the complete bundle before
            extraction, then deterministic code calculates and links every
            finding back to evidence.
          </p>
        </div>
        <aside role="note">
          <strong>Never use real customer or dealer documents here.</strong>
          <span>
            Live AI is off by default, unavailable in CI, and requires an
            explicitly enabled local GPT-5.6 configuration. Submitting while it
            is off returns a safe error and makes no provider call.
          </span>
        </aside>
      </section>

      <div className="lab-grid">
        <section className="lab-card" aria-labelledby="case-metadata-title">
          <div className="lab-card-heading">
            <span>01</span>
            <div>
              <p>Fictional case</p>
              <h2 id="case-metadata-title">Case metadata</h2>
            </div>
          </div>
          <div className="lab-fields two-column">
            {(["dealer", "buyer", "vehicle", "reference"] as const).map(
              (field) => (
                <label key={field}>
                  <span>{field.replaceAll("_", " ")}</span>
                  <input
                    value={metadata[field]}
                    onChange={(event) =>
                      updateMetadata(field, event.currentTarget.value)
                    }
                    maxLength={field === "vehicle" ? 160 : 120}
                    required
                  />
                </label>
              ),
            )}
          </div>
        </section>

        <section className="lab-card" aria-labelledby="source-builder-title">
          <div className="lab-card-heading">
            <span>02</span>
            <div>
              <p>Transient inputs</p>
              <h2 id="source-builder-title">Add a synthetic source</h2>
            </div>
          </div>
          <div className="lab-fields">
            <label>
              <span>Source type</span>
              <select
                value={kind}
                onChange={(event) => {
                  setKind(event.currentTarget.value as IntakeKind);
                  setFile(undefined);
                  setFileInputKey((value) => value + 1);
                }}
                disabled={responseAlreadyAdded}
              >
                <option value="text">Pasted message or email</option>
                <option value="pdf">PDF quote or worksheet</option>
                <option value="image">JPEG or PNG screenshot</option>
                <option value="response" disabled={sources.length === 0}>
                  Later pasted dealer response
                </option>
              </select>
            </label>
            {kind === "text" || kind === "response" ? (
              <label>
                <span>Fictional text</span>
                <textarea
                  value={content}
                  onChange={(event) => setContent(event.currentTarget.value)}
                  maxLength={10_000}
                  rows={7}
                />
              </label>
            ) : (
              <label>
                <span>{sourceKindLabel(kind)}</span>
                <input
                  key={fileInputKey}
                  type="file"
                  accept={
                    kind === "pdf"
                      ? "application/pdf,.pdf"
                      : "image/jpeg,image/png,.jpg,.jpeg,.png"
                  }
                  onChange={(event) => setFile(event.currentTarget.files?.[0])}
                />
              </label>
            )}
            <button
              className="lab-secondary-button"
              type="button"
              onClick={addSource}
              disabled={!canAdd}
            >
              Add synthetic source
            </button>
          </div>

          <ol className="lab-source-list" aria-label="Synthetic trail sources">
            {sources.length === 0 ? (
              <li className="empty">No source has been added.</li>
            ) : (
              sources.map((source, index) => (
                <li key={source.id}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <div>
                    <strong>{source.name}</strong>
                    <small>{sourceKindLabel(source.kind)}</small>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSource(source.id)}
                    aria-label={`Remove ${source.name}`}
                  >
                    Remove
                  </button>
                </li>
              ))
            )}
          </ol>
          <p className="lab-source-limit">{sources.length}/4 sources</p>
        </section>

        <section className="lab-card lab-run-card" aria-labelledby="run-title">
          <div className="lab-card-heading">
            <span>03</span>
            <div>
              <p>Explicit boundary</p>
              <h2 id="run-title">Validate and analyze</h2>
            </div>
          </div>
          <label className="lab-check">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.currentTarget.checked)}
            />
            <span>
              I confirm every source is fictional and contains no real customer
              or dealer data.
            </span>
          </label>
          <label className="lab-confirmation">
            <span>
              Type <code>{CONFIRMATION}</code>
            </span>
            <input
              value={confirmation}
              onChange={(event) => setConfirmation(event.currentTarget.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button
            className="lab-primary-button"
            type="button"
            disabled={
              running ||
              sources.length === 0 ||
              !acknowledged ||
              confirmation !== CONFIRMATION ||
              Object.values(metadata).some((value) => value.trim() === "")
            }
            onClick={analyze}
            aria-busy={running}
          >
            {running
              ? "Validating synthetic trail…"
              : "Analyze synthetic trail"}
          </button>
          <p>
            This control never sends a clarification, stores an upload, or acts
            for a buyer.
          </p>
          <p>
            Each source can require one paid model request. The default local
            cap is one; before extraction begins, a multi-source batch must fit
            entirely within the remaining call cap and conservative spend cap.
            Once a cap is exhausted, only already cached sources can still
            succeed.
          </p>
          {error ? (
            <div className="lab-error" role="alert">
              <strong>{error.code.replaceAll("_", " ")}</strong>
              <span>{error.message}</span>
              <small>No partial result was accepted.</small>
            </div>
          ) : null}
        </section>
      </div>

      {result ? (
        <section className="lab-result" aria-labelledby="lab-result-title">
          <div className="lab-result-header">
            <div>
              <p className="eyebrow">Deterministic projection</p>
              <h2 id="lab-result-title">Evidence-linked trail result</h2>
            </div>
            <span className={`status-stamp ${result.snapshot.status}`}>
              {statusLabel}
            </span>
          </div>

          <div className="lab-metrics">
            <div>
              <strong>{result.snapshot.coverage.score}%</strong>
              <span>Evidence Coverage</span>
            </div>
            <div>
              <strong>
                {formatCurrency(
                  result.snapshot.calculation.calculatedTotalCents,
                )}
              </strong>
              <span>Supported line items</span>
            </div>
            <div>
              <strong>
                {result.snapshot.calculation.unexplainedCents === null
                  ? "Not available"
                  : formatCurrency(
                      Math.abs(result.snapshot.calculation.unexplainedCents),
                    )}
              </strong>
              <span>Absolute difference</span>
            </div>
            <div>
              <strong>{result.snapshot.unresolvedConditionCount}</strong>
              <span>Unresolved conditions</span>
            </div>
          </div>

          <div className="lab-result-grid">
            <section aria-labelledby="lab-findings-title">
              <h3 id="lab-findings-title">Findings and evidence</h3>
              <div className="lab-findings">
                {result.snapshot.findings.map((finding) => (
                  <article key={finding.id}>
                    <div>
                      <span>{finding.category}</span>
                      <strong>{finding.title}</strong>
                    </div>
                    <p>{finding.detail}</p>
                    {[...finding.evidence, ...finding.triggerEvidence].map(
                      (link) => (
                        <blockquote key={`${finding.id}-${link.claimId}`}>
                          “{link.excerpt}”
                          <cite>
                            {result.sources.find(
                              (source) => source.id === link.sourceId,
                            )?.name ?? link.sourceId}
                            {" · "}
                            {link.locator.label}
                            {link.locator.page
                              ? ` · page ${link.locator.page}`
                              : ""}
                          </cite>
                        </blockquote>
                      ),
                    )}
                    {finding.searchedSourceIds?.length ? (
                      <p>
                        Checked sources:{" "}
                        {finding.searchedSourceIds
                          .map(
                            (sourceId) =>
                              result.sources.find(
                                (source) => source.id === sourceId,
                              )?.name ?? sourceId,
                          )
                          .join(", ")}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>

            <aside className="lab-result-side">
              <section>
                <h3>Provider boundary</h3>
                <ul>
                  {result.sourceRuns.map((run) => (
                    <li key={run.sourceId}>
                      <span>{run.sourceId}</span>
                      <strong>
                        {run.cacheHit
                          ? "Validated cache"
                          : run.liveCallMade
                            ? "Live extraction"
                            : "No live call"}
                      </strong>
                    </li>
                  ))}
                </ul>
                <small>
                  {result.budget.callsMade}/{result.budget.maxCalls} configured
                  calls used · estimated $
                  {result.budget.estimatedSpentUsd.toFixed(4)}
                </small>
              </section>

              {result.revision ? (
                <section>
                  <h3>Revision groups</h3>
                  <dl>
                    <div>
                      <dt>Resolved</dt>
                      <dd>{result.revision.resolvedFindingIds.length}</dd>
                    </div>
                    <div>
                      <dt>New</dt>
                      <dd>{result.revision.newFindingIds.length}</dd>
                    </div>
                    <div>
                      <dt>Changed</dt>
                      <dd>{result.revision.changedFindingIds.length}</dd>
                    </div>
                    <div>
                      <dt>Still unresolved</dt>
                      <dd>
                        {result.revision.stillUnresolvedFindingIds.length}
                      </dd>
                    </div>
                  </dl>
                </section>
              ) : null}

              <section>
                <h3>Never-sent clarification</h3>
                <pre>{result.clarificationDraft.message}</pre>
                <button
                  className="lab-secondary-button"
                  type="button"
                  onClick={copyClarification}
                >
                  {copied ? "Copied" : "Copy clarification request"}
                </button>
              </section>
            </aside>
          </div>
        </section>
      ) : null}

      <footer className="lab-footer">
        <span>
          AI interprets. Deterministic code calculates. The buyer decides.
        </span>
        <span>
          Not legal, financial, lending, tax, or contract advice. Nothing is
          sent automatically.
        </span>
      </footer>
    </main>
  );
}
