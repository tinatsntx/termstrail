import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

import {
  createSubmissionSourceFingerprint,
  sha256Hex,
} from "./submission-fingerprint";
import { inspectMp4 } from "./video-artifact";

const root = process.cwd();
const outputDirectory = join(root, "public", "submission");
const videoPath = join(outputDirectory, "termstrail-demo-draft.mp4");
const manifestPath = join(outputDirectory, "video-manifest.json");
const voiceContractPath = join(
  root,
  "evals",
  "live",
  "provenance",
  "openai-voice-request-contract.json",
);

async function main() {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    captureVersion?: string;
    generatedBy?: string;
    processedBy?: string;
    syntheticOnly?: boolean;
    liveRouteRequests?: number;
    narration?: {
      engine?: string;
      model?: string;
      voice?: string;
      aiGenerated?: boolean;
      disclosureRequired?: boolean;
      apiRequests?: number;
      localRecoveryApiRequests?: number;
      localRecoveryReason?: string;
      requestDocumentSha256?: string;
      requestScriptSha256?: string;
      requestContractPath?: string;
      requestContractSha256?: string;
      requestCanonicalSha256?: string;
      inputCharacters?: number;
      rawDurationSeconds?: number;
      targetDurationSeconds?: number;
      rawResponseSha256?: string;
      inputSha256?: string;
      instructionsSha256?: string;
      responseFormat?: string;
      speed?: number;
      maxRetries?: number;
      timeoutMs?: number;
      scriptSha256?: string;
      billing?: {
        providerUsageReturned?: boolean;
        exactCostAvailable?: boolean;
        authorizationCapUsd?: number;
      };
    };
    sourceFingerprint?: {
      algorithm?: string;
      value?: string;
      files?: string[];
    };
    captureScriptSha256?: string;
    voiceScriptSha256?: string;
    recoveryScriptSha256?: string;
    reapplyScriptSha256?: string;
    asset?: {
      filename?: string;
      width?: number;
      height?: number;
      durationSeconds?: number;
      bytes?: number;
      sha256?: string;
      hasVideo?: boolean;
      hasAudio?: boolean;
    };
  };
  const voiceContractBytes = await readFile(voiceContractPath);
  const voiceContract = JSON.parse(voiceContractBytes.toString("utf8")) as {
    request: {
      model: string;
      voice: string;
      input: string;
      response_format: string;
      speed: number;
    };
    requestIntegrity: {
      inputCharacters: number;
      inputSha256: string;
      instructionsSha256: string;
      requestCanonicalSha256: string;
    };
    transport: { apiRequests: number; maxRetries: number; timeoutMs: number };
    sourceProvenance: {
      historicalRequestDocumentSha256: string;
      historicalRequestScriptSha256: string;
    };
    responseEvidence: {
      rawResponseSha256: string;
      rawDurationSeconds: number;
      targetDurationSeconds: number;
      localRecoveryApiRequests: number;
      localRecoveryReason: string;
    };
    billing: {
      providerUsageReturned: boolean;
      exactCostAvailable: boolean;
      authorizationCapUsd: number;
    };
    safety: { disclosureRequired: boolean };
  };
  const [
    video,
    metadata,
    narrationScript,
    captureScript,
    voiceScript,
    recoveryScript,
    reapplyScript,
  ] = await Promise.all([
    readFile(videoPath),
    stat(videoPath),
    readFile(join(root, "docs", "VIDEO_SCRIPT.md")),
    readFile(join(root, "scripts", "capture-demo-video.ts")),
    readFile(join(root, "scripts", "render-openai-voice.ts")),
    readFile(join(root, "scripts", "recover-openai-voice-attempt-1.ts")),
    readFile(join(root, "scripts", "reapply-openai-voice.ts")),
  ]);
  const inspection = inspectMp4(video);
  const currentSourceFingerprint =
    await createSubmissionSourceFingerprint(root);
  const narrationInput = narrationScript
    .toString("utf8")
    .split(/\r?\n/)
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .filter((cells) => /^\d+:\d+–\d+:\d+$/.test(cells[0] ?? "") && cells[2])
    .map((cells) => cells[2]!.replace(/^“|”$/g, ""))
    .join("\n\n");

  const localNarrationIsValid =
    manifest.captureVersion === "private-narrated-demo-v1" &&
    manifest.generatedBy === "npm run capture:video" &&
    manifest.narration?.engine === "local-windows-sapi";
  const openAiNarrationIsValid =
    manifest.captureVersion === "private-narrated-demo-v2-openai-voice" &&
    manifest.generatedBy === "npm run voice:openai -- --confirm-authorized" &&
    manifest.narration?.engine === "openai-speech-api" &&
    manifest.narration.model === voiceContract.request.model &&
    manifest.narration.voice === voiceContract.request.voice &&
    manifest.narration.aiGenerated === true &&
    manifest.narration.disclosureRequired ===
      voiceContract.safety.disclosureRequired &&
    manifest.narration.apiRequests === voiceContract.transport.apiRequests &&
    manifest.narration.inputCharacters ===
      voiceContract.requestIntegrity.inputCharacters &&
    manifest.narration.rawDurationSeconds ===
      voiceContract.responseEvidence.rawDurationSeconds &&
    manifest.narration.targetDurationSeconds ===
      voiceContract.responseEvidence.targetDurationSeconds &&
    manifest.narration.rawResponseSha256 ===
      voiceContract.responseEvidence.rawResponseSha256 &&
    manifest.narration.billing?.providerUsageReturned ===
      voiceContract.billing.providerUsageReturned &&
    manifest.narration.billing.exactCostAvailable ===
      voiceContract.billing.exactCostAvailable &&
    manifest.narration.billing.authorizationCapUsd ===
      voiceContract.billing.authorizationCapUsd &&
    manifest.voiceScriptSha256 === sha256Hex(voiceScript);
  const openAiRecoveryIsValid =
    (manifest.recoveryScriptSha256 === undefined &&
      manifest.narration?.localRecoveryApiRequests === undefined &&
      manifest.narration?.localRecoveryReason === undefined &&
      manifest.narration?.requestDocumentSha256 === undefined &&
      manifest.narration?.requestScriptSha256 === undefined) ||
    (manifest.recoveryScriptSha256 === sha256Hex(recoveryScript) &&
      manifest.narration?.localRecoveryApiRequests ===
        voiceContract.responseEvidence.localRecoveryApiRequests &&
      manifest.narration.localRecoveryReason ===
        voiceContract.responseEvidence.localRecoveryReason &&
      manifest.narration.requestDocumentSha256 ===
        voiceContract.sourceProvenance.historicalRequestDocumentSha256 &&
      manifest.narration.requestScriptSha256 ===
        voiceContract.sourceProvenance.historicalRequestScriptSha256);
  const openAiProcessingIsValid =
    (manifest.processedBy ===
      "node --import tsx scripts/recover-openai-voice-attempt-1.ts --recover-saved-response" &&
      manifest.reapplyScriptSha256 === undefined) ||
    (manifest.processedBy ===
      "npm run voice:reapply -- --from-saved-response" &&
      manifest.reapplyScriptSha256 === sha256Hex(reapplyScript) &&
      manifest.narration?.requestContractPath ===
        "evals/live/provenance/openai-voice-request-contract.json" &&
      manifest.narration.requestContractSha256 ===
        sha256Hex(voiceContractBytes) &&
      manifest.narration.requestCanonicalSha256 ===
        voiceContract.requestIntegrity.requestCanonicalSha256 &&
      manifest.narration.instructionsSha256 ===
        voiceContract.requestIntegrity.instructionsSha256 &&
      manifest.narration.responseFormat ===
        voiceContract.request.response_format &&
      manifest.narration.speed === voiceContract.request.speed &&
      manifest.narration.maxRetries === voiceContract.transport.maxRetries &&
      manifest.narration.timeoutMs === voiceContract.transport.timeoutMs);

  if (
    (!localNarrationIsValid &&
      (!openAiNarrationIsValid ||
        !openAiRecoveryIsValid ||
        !openAiProcessingIsValid)) ||
    manifest.syntheticOnly !== true ||
    manifest.liveRouteRequests !== 0 ||
    narrationInput !== voiceContract.request.input ||
    narrationInput.length !== voiceContract.requestIntegrity.inputCharacters ||
    sha256Hex(narrationInput) !== voiceContract.requestIntegrity.inputSha256 ||
    manifest.narration?.inputSha256 !==
      voiceContract.requestIntegrity.inputSha256 ||
    manifest.narration?.scriptSha256 !== sha256Hex(narrationScript) ||
    manifest.captureScriptSha256 !== sha256Hex(captureScript) ||
    manifest.sourceFingerprint?.algorithm !== "sha256" ||
    manifest.sourceFingerprint.value !== currentSourceFingerprint.value ||
    JSON.stringify(manifest.sourceFingerprint.files) !==
      JSON.stringify(currentSourceFingerprint.files) ||
    manifest.asset?.filename !== "termstrail-demo-draft.mp4" ||
    manifest.asset.width !== 1440 ||
    manifest.asset.height !== 1000 ||
    manifest.asset.durationSeconds !== inspection.durationSeconds ||
    manifest.asset.bytes !== metadata.size ||
    manifest.asset.sha256 !== sha256Hex(video) ||
    manifest.asset.hasVideo !== true ||
    manifest.asset.hasAudio !== true ||
    inspection.width !== 1440 ||
    inspection.height !== 1000 ||
    !inspection.hasVideo ||
    !inspection.hasAudio ||
    inspection.durationSeconds < 165 ||
    inspection.durationSeconds > 180 ||
    metadata.size < 500_000
  ) {
    throw new Error(
      "The private narrated demo is stale, incomplete, or outside the 2:45–3:00 submission window. Regenerate the local capture, then reapply an explicitly authorized OpenAI voice if desired.",
    );
  }

  console.log(
    `Verified a ${inspection.durationSeconds.toFixed(1)}s source-fresh synthetic MP4 with ${openAiNarrationIsValid ? "disclosed OpenAI-generated narration" : "local narration"}, video, and 0 live route requests.`,
  );
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
