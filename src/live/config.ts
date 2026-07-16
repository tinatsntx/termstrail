import { LiveExtractionError } from "./errors";

export const DEFAULT_LIVE_MODEL = "gpt-5.6";
export const LIVE_MAX_OUTPUT_TOKENS = 2_500;
export const LIVE_MIN_OUTPUT_TOKENS = 256;
export const DEFAULT_RUN_LOG_PATH = ".termstrail/live-runs.jsonl";

export interface LiveAiConfig {
  apiKey: string;
  model: string;
  maxCalls: number;
  maxUsd?: number;
  maxOutputTokens: number;
  runLogPath: string;
}

type Environment = Readonly<Record<string, string | undefined>>;

function parsePositiveInteger(value: string | undefined, fallback: number) {
  const parsed = value === undefined || value === "" ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 100) {
    throw new LiveExtractionError(
      "invalid_live_config",
      "The live call cap must be an integer from 1 through 100.",
    );
  }
  return parsed;
}

function parseOptionalUsd(value: string | undefined) {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1_000) {
    throw new LiveExtractionError(
      "invalid_live_config",
      "The live spend cap must be a positive amount no greater than 1000 USD.",
    );
  }
  return parsed;
}

function parseMaxOutputTokens(value: string | undefined) {
  if (value === undefined || value.trim() === "") {
    return LIVE_MAX_OUTPUT_TOKENS;
  }
  const parsed = Number(value);
  if (
    !Number.isInteger(parsed) ||
    parsed < LIVE_MIN_OUTPUT_TOKENS ||
    parsed > LIVE_MAX_OUTPUT_TOKENS
  ) {
    throw new LiveExtractionError(
      "invalid_live_config",
      `The live output cap must be an integer from ${LIVE_MIN_OUTPUT_TOKENS} through ${LIVE_MAX_OUTPUT_TOKENS}.`,
    );
  }
  return parsed;
}

function isCiEnvironment(environment: Environment) {
  const ci = environment.CI?.toLowerCase();
  return (
    ci === "1" ||
    ci === "true" ||
    environment.GITHUB_ACTIONS?.toLowerCase() === "true"
  );
}

export function loadLiveAiConfig(
  environment: Environment = process.env,
): LiveAiConfig {
  if (environment.TERMS_TRAIL_LIVE_AI !== "1") {
    throw new LiveExtractionError(
      "live_disabled",
      "Live AI is disabled. The offline synthetic demonstration remains available.",
    );
  }

  if (isCiEnvironment(environment)) {
    throw new LiveExtractionError(
      "ci_forbidden",
      "Live AI is never available in CI.",
    );
  }

  const apiKey = environment.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new LiveExtractionError(
      "missing_api_key",
      "Live AI requires a locally supplied OpenAI API key.",
    );
  }

  const model = (environment.TERMS_TRAIL_MODEL ?? DEFAULT_LIVE_MODEL).trim();
  if (!/^gpt-5\.6(?:$|-)/.test(model)) {
    throw new LiveExtractionError(
      "invalid_live_config",
      "TermsTrail live extraction is restricted to the GPT-5.6 model family.",
    );
  }

  return {
    apiKey,
    model,
    maxCalls: parsePositiveInteger(environment.TERMS_TRAIL_MAX_LIVE_CALLS, 1),
    maxUsd: parseOptionalUsd(environment.TERMS_TRAIL_MAX_LIVE_USD),
    maxOutputTokens: parseMaxOutputTokens(
      environment.TERMS_TRAIL_MAX_OUTPUT_TOKENS,
    ),
    runLogPath: DEFAULT_RUN_LOG_PATH,
  };
}
