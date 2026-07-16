import { spawnSync } from "node:child_process";
import { access, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  createSubmissionSourceFingerprint,
  sha256Hex,
} from "./submission-fingerprint";
import { inspectMp4 } from "./video-artifact";

const root = process.cwd();
const stateDirectory = join(root, ".termstrail");
const outputDirectory = join(root, "public", "submission");
const videoPath = join(outputDirectory, "termstrail-demo-draft.mp4");
const manifestPath = join(outputDirectory, "video-manifest.json");
const lockPath = join(stateDirectory, "openai-voice-attempt-1.lock");
const resultPath = join(stateDirectory, "openai-voice-result.json");
const rawNarrationPath = join(stateDirectory, "openai-marin-narration-raw.wav");
const adjustedNarrationPath = join(
  stateDirectory,
  "openai-marin-narration-reapplied.wav",
);
const temporaryVideoPath = join(
  outputDirectory,
  "termstrail-demo-draft.reapply.tmp.mp4",
);
const temporaryManifestPath = join(
  outputDirectory,
  "video-manifest.reapply.tmp.json",
);
const voiceContractPath = join(
  root,
  "evals",
  "live",
  "provenance",
  "openai-voice-request-contract.json",
);

interface VoiceContract {
  request: {
    model: string;
    voice: string;
    input: string;
    instructions: string;
    response_format: string;
    speed: number;
  };
  requestIntegrity: {
    requestCanonicalSha256: string;
    inputCharacters: number;
    inputSha256: string;
    instructionsSha256: string;
  };
  transport: {
    maxRetries: number;
    timeoutMs: number;
    apiRequests: number;
  };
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
    priceDate: string;
    textInputUsdPerMillionTokens: number;
    audioOutputUsdPerMillionTokens: number;
    providerUsageReturned: boolean;
    exactCostAvailable: boolean;
    authorizationCapUsd: number;
  };
  safety: {
    aiGenerated: boolean;
    disclosureRequired: boolean;
    additionalProviderCallsRequiredForVerification: number;
  };
}

interface LocalCaptureManifest {
  captureVersion?: string;
  generatedFrom?: string;
  syntheticOnly?: boolean;
  liveRouteRequests?: number;
  sourceFingerprint?: {
    algorithm?: string;
    value?: string;
    files?: string[];
  };
  narration?: { engine?: string };
  asset?: { sha256?: string };
}

function subprocessEnvironment() {
  const environment = { ...process.env };
  delete environment.OPENAI_API_KEY;
  return environment;
}

function runCommand(command: string, args: string[]) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: subprocessEnvironment(),
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} failed with status ${String(result.status)}.\n${result.stdout}\n${result.stderr}`,
    );
  }
  return `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
}

async function findFfmpeg() {
  const configured = process.env.TERMS_TRAIL_FFMPEG_PATH?.trim();
  if (configured) {
    await access(configured);
    return configured;
  }

  const result = spawnSync(
    process.env.PYTHON ?? "python",
    ["-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"],
    {
      encoding: "utf8",
      env: subprocessEnvironment(),
      windowsHide: true,
    },
  );
  const discovered = result.status === 0 ? result.stdout.trim() : "";
  if (!discovered) {
    throw new Error(
      "Set TERMS_TRAIL_FFMPEG_PATH to a full FFmpeg build before local voice reapplication.",
    );
  }
  await access(discovered);
  return discovered;
}

async function pathExists(path: string) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function wavDurationSeconds(data: Buffer) {
  if (
    data.toString("ascii", 0, 4) !== "RIFF" ||
    data.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new Error("The saved OpenAI Speech response is not a WAV file.");
  }

  let offset = 12;
  let byteRate = 0;
  let dataBytes = 0;
  while (offset + 8 <= data.length) {
    const id = data.toString("ascii", offset, offset + 4);
    const declaredSize = data.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (id === "fmt " && declaredSize >= 12) {
      byteRate = data.readUInt32LE(payload + 8);
    }
    if (id === "data") {
      dataBytes = Math.min(declaredSize, data.length - payload);
      break;
    }
    offset = payload + declaredSize + (declaredSize % 2);
  }
  if (byteRate <= 0 || dataBytes <= 0) {
    throw new Error("The saved OpenAI Speech WAV is missing audio metadata.");
  }
  return dataBytes / byteRate;
}

function extractNarration(document: string) {
  return document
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
}

async function main() {
  if (process.argv[2] !== "--from-saved-response") {
    throw new Error(
      "Use --from-saved-response; this script contains no OpenAI client or provider request path.",
    );
  }
  delete process.env.OPENAI_API_KEY;

  const requiredPaths = [lockPath, resultPath, rawNarrationPath];
  const missing = (
    await Promise.all(
      requiredPaths.map(async (path) => ({
        path,
        exists: await pathExists(path),
      })),
    )
  ).filter((item) => !item.exists);
  if (missing.length > 0) {
    throw new Error(
      `Saved voice evidence is missing: ${missing.map((item) => item.path).join(", ")}`,
    );
  }
  if (
    (await pathExists(temporaryVideoPath)) ||
    (await pathExists(temporaryManifestPath))
  ) {
    throw new Error(
      "A prior local reapplication left a temporary artifact; inspect it before retrying.",
    );
  }

  const [
    contractBytes,
    lockValue,
    resultValue,
    narrationDocument,
    rawNarration,
  ] = await Promise.all([
    readFile(voiceContractPath),
    readFile(lockPath, "utf8"),
    readFile(resultPath, "utf8"),
    readFile(join(root, "docs", "VIDEO_SCRIPT.md"), "utf8"),
    readFile(rawNarrationPath),
  ]);
  const contract = JSON.parse(contractBytes.toString("utf8")) as VoiceContract;
  const lock = JSON.parse(lockValue) as {
    attempt?: number;
    model?: string;
    voice?: string;
  };
  const result = JSON.parse(resultValue) as {
    attempt?: number;
    status?: string;
    apiRequests?: number;
    localRecoveryApiRequests?: number;
    model?: string;
    voice?: string;
    rawResponseSha256?: string;
    recoveryScriptSha256?: string;
  };
  if (
    lock.attempt !== 1 ||
    lock.model !== contract.request.model ||
    lock.voice !== contract.request.voice ||
    result.attempt !== 1 ||
    result.status !== "succeeded-after-local-recovery" ||
    result.apiRequests !== contract.transport.apiRequests ||
    result.localRecoveryApiRequests !==
      contract.responseEvidence.localRecoveryApiRequests ||
    result.model !== contract.request.model ||
    result.voice !== contract.request.voice ||
    result.rawResponseSha256 !== contract.responseEvidence.rawResponseSha256
  ) {
    throw new Error(
      "The saved one-call voice state does not match its contract.",
    );
  }
  if (
    contract.safety.additionalProviderCallsRequiredForVerification !== 0 ||
    sha256Hex(rawNarration) !== contract.responseEvidence.rawResponseSha256
  ) {
    throw new Error(
      "The saved raw narration failed its zero-call integrity gate.",
    );
  }
  const narrationInput = extractNarration(narrationDocument);
  if (
    narrationInput !== contract.request.input ||
    narrationInput.length !== contract.requestIntegrity.inputCharacters ||
    sha256Hex(narrationInput) !== contract.requestIntegrity.inputSha256
  ) {
    throw new Error(
      "The current narration table no longer reconstructs the authorized provider input.",
    );
  }

  const sourceManifest = JSON.parse(
    await readFile(manifestPath, "utf8"),
  ) as LocalCaptureManifest;
  const sourceVideo = await readFile(videoPath);
  const sourceFingerprint = await createSubmissionSourceFingerprint(root);
  if (
    sourceManifest.captureVersion !== "private-narrated-demo-v1" ||
    sourceManifest.narration?.engine !== "local-windows-sapi" ||
    sourceManifest.syntheticOnly !== true ||
    sourceManifest.liveRouteRequests !== 0 ||
    sourceManifest.asset?.sha256 !== sha256Hex(sourceVideo) ||
    sourceManifest.sourceFingerprint?.value !== sourceFingerprint.value ||
    JSON.stringify(sourceManifest.sourceFingerprint.files) !==
      JSON.stringify(sourceFingerprint.files)
  ) {
    throw new Error(
      "Run npm run capture:video first; the source must be a current verified local-SAPI capture.",
    );
  }

  const rawDurationSeconds = wavDurationSeconds(rawNarration);
  if (
    Number(rawDurationSeconds.toFixed(3)) !==
    contract.responseEvidence.rawDurationSeconds
  ) {
    throw new Error(
      "The saved raw narration duration does not match its contract.",
    );
  }
  const targetDurationSeconds = contract.responseEvidence.targetDurationSeconds;
  const tempo = rawDurationSeconds / targetDurationSeconds;
  if (tempo < 0.5 || tempo > 2) {
    throw new Error(`Required audio tempo ${tempo.toFixed(4)} is unsafe.`);
  }

  const ffmpeg = await findFfmpeg();
  runCommand(ffmpeg, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-i",
    rawNarrationPath,
    "-af",
    `atempo=${tempo.toFixed(6)},apad=pad_dur=${targetDurationSeconds},atrim=duration=${targetDurationSeconds},loudnorm=I=-16:LRA=11:TP=-1.5`,
    "-ar",
    "48000",
    "-ac",
    "1",
    adjustedNarrationPath,
  ]);
  runCommand(ffmpeg, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-i",
    videoPath,
    "-i",
    adjustedNarrationPath,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-t",
    String(targetDurationSeconds),
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    temporaryVideoPath,
  ]);

  const replacement = await readFile(temporaryVideoPath);
  const inspection = inspectMp4(replacement);
  if (
    inspection.width !== 1440 ||
    inspection.height !== 1000 ||
    inspection.durationSeconds !== targetDurationSeconds ||
    !inspection.hasVideo ||
    !inspection.hasAudio
  ) {
    throw new Error("The locally reapplied MP4 failed inspection.");
  }

  const [metadata, captureScript, voiceScript, recoveryScript, reapplyScript] =
    await Promise.all([
      stat(temporaryVideoPath),
      readFile(join(root, "scripts", "capture-demo-video.ts")),
      readFile(join(root, "scripts", "render-openai-voice.ts")),
      readFile(join(root, "scripts", "recover-openai-voice-attempt-1.ts")),
      readFile(join(root, "scripts", "reapply-openai-voice.ts")),
    ]);
  const nextManifest = {
    captureVersion: "private-narrated-demo-v2-openai-voice",
    generatedBy: "npm run voice:openai -- --confirm-authorized",
    processedBy: "npm run voice:reapply -- --from-saved-response",
    generatedFrom: sourceManifest.generatedFrom,
    syntheticOnly: true,
    liveRouteRequests: 0,
    sourceFingerprint,
    captureScriptSha256: sha256Hex(captureScript),
    voiceScriptSha256: sha256Hex(voiceScript),
    recoveryScriptSha256:
      result.recoveryScriptSha256 ?? sha256Hex(recoveryScript),
    reapplyScriptSha256: sha256Hex(reapplyScript),
    narration: {
      engine: "openai-speech-api",
      model: contract.request.model,
      voice: contract.request.voice,
      aiGenerated: contract.safety.aiGenerated,
      disclosureRequired: contract.safety.disclosureRequired,
      apiRequests: contract.transport.apiRequests,
      localRecoveryApiRequests:
        contract.responseEvidence.localRecoveryApiRequests,
      localRecoveryReason: contract.responseEvidence.localRecoveryReason,
      requestContractPath:
        "evals/live/provenance/openai-voice-request-contract.json",
      requestContractSha256: sha256Hex(contractBytes),
      requestCanonicalSha256: contract.requestIntegrity.requestCanonicalSha256,
      requestDocumentSha256:
        contract.sourceProvenance.historicalRequestDocumentSha256,
      requestScriptSha256:
        contract.sourceProvenance.historicalRequestScriptSha256,
      inputCharacters: contract.requestIntegrity.inputCharacters,
      rawDurationSeconds: contract.responseEvidence.rawDurationSeconds,
      targetDurationSeconds,
      rawResponseSha256: contract.responseEvidence.rawResponseSha256,
      inputSha256: contract.requestIntegrity.inputSha256,
      instructionsSha256: contract.requestIntegrity.instructionsSha256,
      responseFormat: contract.request.response_format,
      speed: contract.request.speed,
      maxRetries: contract.transport.maxRetries,
      timeoutMs: contract.transport.timeoutMs,
      scriptSha256: sha256Hex(narrationDocument),
      billing: contract.billing,
    },
    encoder: runCommand(ffmpeg, ["-version"]).split(/\r?\n/)[0],
    asset: {
      filename: "termstrail-demo-draft.mp4",
      width: inspection.width,
      height: inspection.height,
      durationSeconds: inspection.durationSeconds,
      bytes: metadata.size,
      sha256: sha256Hex(replacement),
      hasVideo: inspection.hasVideo,
      hasAudio: inspection.hasAudio,
    },
  };
  await writeFile(
    temporaryManifestPath,
    `${JSON.stringify(nextManifest, null, 2)}\n`,
    { flag: "wx" },
  );

  const backupSuffix = `${Date.now()}-${sourceFingerprint.value.slice(0, 12)}`;
  const backupVideoPath = join(
    stateDirectory,
    `termstrail-demo-local-sapi-${backupSuffix}.mp4`,
  );
  const backupManifestPath = join(
    stateDirectory,
    `video-manifest-local-sapi-${backupSuffix}.json`,
  );
  let videoBackedUp = false;
  let manifestBackedUp = false;
  try {
    await rename(videoPath, backupVideoPath);
    videoBackedUp = true;
    await rename(manifestPath, backupManifestPath);
    manifestBackedUp = true;
    await rename(temporaryVideoPath, videoPath);
    await rename(temporaryManifestPath, manifestPath);
  } catch (error) {
    if (videoBackedUp)
      await rename(backupVideoPath, videoPath).catch(() => undefined);
    if (manifestBackedUp) {
      await rename(backupManifestPath, manifestPath).catch(() => undefined);
    }
    throw new Error(
      "The local voice reapplication swap failed and was rolled back.",
      {
        cause: error,
      },
    );
  }

  console.log(
    `Reapplied the saved ${contract.request.voice} narration to the current source-fresh video with 0 additional API requests; final video is ${inspection.durationSeconds.toFixed(1)}s.`,
  );
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
