import { spawnSync } from "node:child_process";
import {
  access,
  copyFile,
  readFile,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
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
  "openai-marin-narration-adjusted.wav",
);
const backupVideoPath = join(stateDirectory, "termstrail-demo-local-sapi.mp4");
const backupManifestPath = join(
  stateDirectory,
  "video-manifest-local-sapi.json",
);
const temporaryVideoPath = join(
  outputDirectory,
  "termstrail-demo-draft.openai.tmp.mp4",
);
const temporaryManifestPath = join(
  outputDirectory,
  "video-manifest.openai.tmp.json",
);
const temporaryResultPath = join(
  stateDirectory,
  "openai-voice-result.tmp.json",
);

const model = "gpt-4o-mini-tts-2025-12-15";
const voice = "marin";
const targetDurationSeconds = 178;
const authorizationCapUsd = 0.15;
const requestScriptSha256 =
  "09aa899136ea8a07d949220b7b8361b313ebba4c291de2c3392b6fa75854c900";

interface VideoManifest {
  captureVersion?: string;
  generatedFrom?: string;
  syntheticOnly?: boolean;
  liveRouteRequests?: number;
  sourceFingerprint?: {
    algorithm?: string;
    value?: string;
    files?: string[];
  };
  narration?: {
    engine?: string;
    scriptSha256?: string;
  };
  asset?: {
    sha256?: string;
  };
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
      "Set TERMS_TRAIL_FFMPEG_PATH to a full FFmpeg build before local recovery.",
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
      const availableBytes = data.length - payload;
      dataBytes = Math.min(declaredSize, availableBytes);
      break;
    }
    offset = payload + declaredSize + (declaredSize % 2);
  }
  if (byteRate <= 0 || dataBytes <= 0) {
    throw new Error("The saved OpenAI Speech WAV is missing audio metadata.");
  }
  return dataBytes / byteRate;
}

async function validateRecoveryState() {
  const requiredPaths = [lockPath, rawNarrationPath];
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
      `Local recovery is missing the saved one-request evidence: ${missing.map((item) => item.path).join(", ")}`,
    );
  }

  const forbiddenPaths = [
    resultPath,
    adjustedNarrationPath,
    backupVideoPath,
    backupManifestPath,
    temporaryVideoPath,
    temporaryManifestPath,
    temporaryResultPath,
  ];
  const existing = (
    await Promise.all(
      forbiddenPaths.map(async (path) => ({
        path,
        exists: await pathExists(path),
      })),
    )
  ).filter((item) => item.exists);
  if (existing.length > 0) {
    throw new Error(
      `Local recovery is not pristine: ${existing.map((item) => item.path).join(", ")}`,
    );
  }

  const lock = JSON.parse(await readFile(lockPath, "utf8")) as {
    attempt?: number;
    model?: string;
    voice?: string;
  };
  if (lock.attempt !== 1 || lock.model !== model || lock.voice !== voice) {
    throw new Error("The saved attempt lock does not match request 1/marin.");
  }

  const requestScript = await readFile(
    join(root, "scripts", "render-openai-voice.ts"),
  );
  if (sha256Hex(requestScript) !== requestScriptSha256) {
    throw new Error(
      "The exact script used for the one OpenAI request changed before recovery.",
    );
  }
}

async function validateCurrentVideo() {
  const manifest = JSON.parse(
    await readFile(manifestPath, "utf8"),
  ) as VideoManifest;
  const video = await readFile(videoPath);
  const currentFingerprint = await createSubmissionSourceFingerprint(root);
  if (
    manifest.captureVersion !== "private-narrated-demo-v1" ||
    manifest.narration?.engine !== "local-windows-sapi" ||
    manifest.syntheticOnly !== true ||
    manifest.liveRouteRequests !== 0 ||
    manifest.asset?.sha256 !== sha256Hex(video) ||
    manifest.sourceFingerprint?.value !== currentFingerprint.value ||
    JSON.stringify(manifest.sourceFingerprint.files) !==
      JSON.stringify(currentFingerprint.files)
  ) {
    throw new Error(
      "The public source video changed after the one OpenAI request; recovery stopped.",
    );
  }
  return { manifest, video, currentFingerprint };
}

async function main() {
  if (process.argv[2] !== "--recover-saved-response") {
    throw new Error(
      "Use --recover-saved-response; this script has no OpenAI client or API path.",
    );
  }
  delete process.env.OPENAI_API_KEY;
  await validateRecoveryState();
  const source = await validateCurrentVideo();
  const rawNarration = await readFile(rawNarrationPath);
  const rawDurationSeconds = wavDurationSeconds(rawNarration);
  if (rawDurationSeconds < 120 || rawDurationSeconds > 240) {
    throw new Error(
      `The saved one-request narration is ${rawDurationSeconds.toFixed(1)}s, outside the safe local processing window.`,
    );
  }

  const ffmpeg = await findFfmpeg();
  const tempo = rawDurationSeconds / targetDurationSeconds;
  if (tempo < 0.5 || tempo > 2) {
    throw new Error(`Required audio tempo ${tempo.toFixed(4)} is unsafe.`);
  }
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
  const replacementInspection = inspectMp4(replacement);
  if (
    replacementInspection.width !== 1440 ||
    replacementInspection.height !== 1000 ||
    !replacementInspection.hasVideo ||
    !replacementInspection.hasAudio ||
    replacementInspection.durationSeconds !== targetDurationSeconds
  ) {
    throw new Error("The locally recovered MP4 failed inspection.");
  }

  const [metadata, narrationScript, captureScript, recoveryScript] =
    await Promise.all([
      stat(temporaryVideoPath),
      readFile(join(root, "docs", "VIDEO_SCRIPT.md")),
      readFile(join(root, "scripts", "capture-demo-video.ts")),
      readFile(join(root, "scripts", "recover-openai-voice-attempt-1.ts")),
    ]);
  const completedAtUtc = new Date().toISOString();
  const nextManifest = {
    captureVersion: "private-narrated-demo-v2-openai-voice",
    generatedBy: "npm run voice:openai -- --confirm-authorized",
    processedBy:
      "node --import tsx scripts/recover-openai-voice-attempt-1.ts --recover-saved-response",
    generatedFrom: source.manifest.generatedFrom,
    syntheticOnly: true,
    liveRouteRequests: 0,
    sourceFingerprint: source.currentFingerprint,
    captureScriptSha256: sha256Hex(captureScript),
    voiceScriptSha256: requestScriptSha256,
    recoveryScriptSha256: sha256Hex(recoveryScript),
    narration: {
      engine: "openai-speech-api",
      model,
      voice,
      aiGenerated: true,
      disclosureRequired: true,
      apiRequests: 1,
      localRecoveryApiRequests: 0,
      localRecoveryReason: "streaming-wav-size-placeholder",
      inputCharacters: 2334,
      rawDurationSeconds: Number(rawDurationSeconds.toFixed(3)),
      targetDurationSeconds,
      rawResponseSha256: sha256Hex(rawNarration),
      scriptSha256: sha256Hex(narrationScript),
      billing: {
        priceDate: "2026-07-15",
        textInputUsdPerMillionTokens: 0.6,
        audioOutputUsdPerMillionTokens: 12,
        providerUsageReturned: false,
        exactCostAvailable: false,
        authorizationCapUsd,
      },
    },
    encoder: runCommand(ffmpeg, ["-version"]).split(/\r?\n/)[0],
    asset: {
      filename: "termstrail-demo-draft.mp4",
      width: replacementInspection.width,
      height: replacementInspection.height,
      durationSeconds: replacementInspection.durationSeconds,
      bytes: metadata.size,
      sha256: sha256Hex(replacement),
      hasVideo: replacementInspection.hasVideo,
      hasAudio: replacementInspection.hasAudio,
    },
  };
  const nextResult = {
    attempt: 1,
    status: "succeeded-after-local-recovery",
    completedAtUtc,
    apiRequests: 1,
    localRecoveryApiRequests: 0,
    model,
    voice,
    inputCharacters: 2334,
    rawDurationSeconds: Number(rawDurationSeconds.toFixed(3)),
    finalDurationSeconds: replacementInspection.durationSeconds,
    authorizationCapUsd,
    providerUsageReturned: false,
    exactCostAvailable: false,
    requestScriptSha256,
    recoveryScriptSha256: sha256Hex(recoveryScript),
    rawResponseSha256: sha256Hex(rawNarration),
    previousVideoSha256: sha256Hex(source.video),
    replacementVideoSha256: sha256Hex(replacement),
  };
  await writeFile(
    temporaryManifestPath,
    `${JSON.stringify(nextManifest, null, 2)}\n`,
    { flag: "wx" },
  );
  await writeFile(
    temporaryResultPath,
    `${JSON.stringify(nextResult, null, 2)}\n`,
    { flag: "wx" },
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
    await rename(temporaryResultPath, resultPath);
  } catch (error) {
    const rollbackFailures: string[] = [];
    if (videoBackedUp) {
      try {
        await copyFile(backupVideoPath, videoPath);
      } catch (rollbackError) {
        rollbackFailures.push(`video: ${String(rollbackError)}`);
      }
    }
    if (manifestBackedUp) {
      try {
        await copyFile(backupManifestPath, manifestPath);
      } catch (rollbackError) {
        rollbackFailures.push(`manifest: ${String(rollbackError)}`);
      }
    }
    const rollbackSummary =
      rollbackFailures.length === 0
        ? "The original public video and manifest were restored."
        : `Rollback failures: ${rollbackFailures.join("; ")}`;
    throw new Error(`Local voice recovery swap failed. ${rollbackSummary}`, {
      cause: error,
    });
  }

  console.log(
    `Recovered the saved ${rawDurationSeconds.toFixed(1)}s marin response locally with 0 additional API requests; final video is ${replacementInspection.durationSeconds.toFixed(1)}s.`,
  );
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
