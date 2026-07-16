import { describe, expect, it } from "vitest";

import { loadLiveAiConfig } from "./config";
import { LiveExtractionError } from "./errors";

function expectCode(action: () => unknown, code: string) {
  try {
    action();
    throw new Error("Expected live configuration to fail.");
  } catch (error) {
    expect(error).toBeInstanceOf(LiveExtractionError);
    expect((error as LiveExtractionError).code).toBe(code);
  }
}

describe("live AI configuration", () => {
  it("is disabled unless the opt-in flag is exactly one", () => {
    expectCode(
      () => loadLiveAiConfig({ OPENAI_API_KEY: "local-test-key" }),
      "live_disabled",
    );
  });

  it("forbids live calls in CI even if a key and opt-in are present", () => {
    expectCode(
      () =>
        loadLiveAiConfig({
          CI: "1",
          TERMS_TRAIL_LIVE_AI: "1",
          OPENAI_API_KEY: "local-test-key",
        }),
      "ci_forbidden",
    );
  });

  it("requires a local key after opt-in", () => {
    expectCode(
      () => loadLiveAiConfig({ TERMS_TRAIL_LIVE_AI: "1" }),
      "missing_api_key",
    );
  });

  it("loads the bounded GPT-5.6 defaults without exposing any broader mode", () => {
    const config = loadLiveAiConfig({
      TERMS_TRAIL_LIVE_AI: "1",
      OPENAI_API_KEY: "local-test-key",
    });

    expect(config).toMatchObject({
      model: "gpt-5.6",
      maxCalls: 1,
      maxOutputTokens: 2_500,
    });
    expect(config.maxUsd).toBeUndefined();
  });

  it("rejects a non-GPT-5.6 model and invalid caps", () => {
    expectCode(
      () =>
        loadLiveAiConfig({
          TERMS_TRAIL_LIVE_AI: "1",
          OPENAI_API_KEY: "local-test-key",
          TERMS_TRAIL_MODEL: "gpt-4.1",
        }),
      "invalid_live_config",
    );
    expectCode(
      () =>
        loadLiveAiConfig({
          TERMS_TRAIL_LIVE_AI: "1",
          OPENAI_API_KEY: "local-test-key",
          TERMS_TRAIL_MAX_LIVE_CALLS: "0",
        }),
      "invalid_live_config",
    );
    expectCode(
      () =>
        loadLiveAiConfig({
          TERMS_TRAIL_LIVE_AI: "1",
          OPENAI_API_KEY: "local-test-key",
          TERMS_TRAIL_MAX_OUTPUT_TOKENS: "255",
        }),
      "invalid_live_config",
    );
  });

  it("allows a narrower output ceiling for a purpose-bounded request", () => {
    expect(
      loadLiveAiConfig({
        TERMS_TRAIL_LIVE_AI: "1",
        OPENAI_API_KEY: "local-test-key",
        TERMS_TRAIL_MAX_OUTPUT_TOKENS: "512",
      }).maxOutputTokens,
    ).toBe(512);
  });
});
