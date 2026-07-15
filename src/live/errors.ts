export type LiveExtractionErrorCode =
  | "live_disabled"
  | "ci_forbidden"
  | "missing_api_key"
  | "invalid_live_config"
  | "real_data_forbidden"
  | "source_limit"
  | "unsupported_source"
  | "invalid_source"
  | "source_too_large"
  | "page_limit"
  | "call_limit"
  | "spend_limit"
  | "cache_invalid"
  | "provider_failed"
  | "provider_refused"
  | "provider_incomplete"
  | "invalid_structured_output"
  | "invalid_evidence_references"
  | "run_log_failed";

export class LiveExtractionError extends Error {
  readonly code: LiveExtractionErrorCode;

  constructor(code: LiveExtractionErrorCode, message: string) {
    super(message);
    this.name = "LiveExtractionError";
    this.code = code;
  }
}

export function asLiveExtractionError(error: unknown): LiveExtractionError {
  if (error instanceof LiveExtractionError) {
    return error;
  }

  return new LiveExtractionError(
    "provider_failed",
    "The live extraction provider failed. No analysis was accepted.",
  );
}
