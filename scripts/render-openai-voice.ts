import { spawnSync } from "node:child_process";
import {
  access,
  copyFile,
  mkdir,
  open,
  readFile,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

import OpenAI from "openai";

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
const instructions = [
  "Use a polished, warm, trustworthy product-demo voice.",
  "Speak clearly at a measured pace of roughly 115 words per minute.",
  "Keep the delivery confident but not promotional or dramatic.",
  "Read the text exactly as written and pause naturally between paragraphs.",
].join(" ");

interface VideoManifest {
  captureVersion?: string;
  generatedBy?: string;
  generatedFrom?: string;
  syntheticOnly?: boolean;
  liveRouteRequests?: number;
  sourceFingerprint?: {
    algorithm?: string;
    value?: string;
    files?: string[];
  };
  captureScriptSha256?: string;
  encoder?: string;
  narration?: {
    engine?: string;
    scriptSha256?: string;
  };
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
      "Set TERMS_TRAIL_FFMPEG_PATH to a full FFmpeg build before replacing narration.",
    );
  }
  await access(discovered);
  return discovered;
}

function seconds(value: string) {
  const [minutes, remainder] = value.split(":").map(Number);
  if (!Number.isFinite(minutes) || !Number.isFinite(remainder)) {
    throw new Error(`Invalid video-script time ${value}.`);
  }
  return minutes! * 60 + remainder!;
}

async function readNarration() {
  const script = await readFile(join(root, "docs", "VIDEO_SCRIPT.md"), "utf8");
  const scenes: Array<{
    startSeconds: number;
    endSeconds: number;
    narration: string;
  }> = [];
  for (const line of script.split(/\r?\n/)) {
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (!/^\d+:\d+–\d+:\d+$/.test(cells[0] ?? "") || !cells[2]) {
      continue;
    }
    const [start, end] = cells[0]!.split("–");
    scenes.push({
      startSeconds: seconds(start!),
      endSeconds: seconds(end!),
      narration: cells[2]!.replace(/^“|”$/g, ""),
    });
  }
  if (
    scenes.length !== 9 ||
    scenes[0]?.startSeconds !== 0 ||
    scenes.at(-1)?.endSeconds !== 180
  ) {
    throw new Error(
      "docs/VIDEO_SCRIPT.md must retain the nine-scene 0:00–3:00 narration table.",
    );
  }

  const input = scenes.map((scene) => scene.narration).join("\n\n");
  if (input.length > 4_096) {
    throw new Error("The OpenAI Speech input exceeds the 4,096-character cap.");
  }
  return { input, script };
}

function wavDurationSeconds(data: Buffer) {
  if (
    data.toString("ascii", 0, 4) !== "RIFF" ||
    data.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new Error("OpenAI Speech did not return a valid WAV file.");
  }

  let offset = 12;
  let byteRate = 0;
  let dataBytes = 0;
  while (offset + 8 <= data.length) {
    const id = data.toString("ascii", offset, offset + 4);
    const size = data.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (id === "fmt " && size >= 12) byteRate = data.readUInt32LE(payload + 8);
    if (id === "data") {
      dataBytes = Math.min(size, data.length - payload);
      break;
    }
    offset = payload + size + (size % 2);
  }
  if (byteRate <= 0 || dataBytes <= 0) {
    throw new Error("OpenAI Speech WAV is missing audio metadata.");
  }
  return dataBytes / byteRate;
}

async function pathExists(path: string) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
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
      "The source video is not a current, verified local-SAPI capture. Run `npm run capture:video` first.",
    );
  }
  return { manifest, video, currentFingerprint };
}

function verifyAuthorization() {
  if (process.env.TERMS_TRAIL_OPENAI_VOICE_AUTHORIZED !== "1") {
    throw new Error("TERMS_TRAIL_OPENAI_VOICE_AUTHORIZED must equal 1.");
  }
  if (process.env.TERMS_TRAIL_OPENAI_VOICE !== voice) {
    throw new Error(`TERMS_TRAIL_OPENAI_VOICE must equal ${voice}.`);
  }
  if (process.env.TERMS_TRAIL_MAX_VOICE_CALLS !== "1") {
    throw new Error("TERMS_TRAIL_MAX_VOICE_CALLS must equal 1.");
  }
  if (Number(process.env.TERMS_TRAIL_MAX_VOICE_USD) !== authorizationCapUsd) {
    throw new Error(
      `TERMS_TRAIL_MAX_VOICE_USD must equal ${authorizationCapUsd.toFixed(2)}.`,
    );
  }
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not available to the local process.");
  }
}

async function main() {
  const mode = process.argv[2];
  if (mode !== "--dry-run" && mode !== "--confirm-authorized") {
    throw new Error(
      "Use `--dry-run` or `--confirm-authorized`; no paid request runs by default.",
    );
  }

  await mkdir(stateDirectory, { recursive: true });
  const { input, script } = await readNarration();
  const source = await validateCurrentVideo();
  const blockedPaths = [
    lockPath,
    resultPath,
    rawNarrationPath,
    adjustedNarrationPath,
    backupVideoPath,
    backupManifestPath,
    temporaryVideoPath,
    temporaryManifestPath,
    temporaryResultPath,
  ];
  const existing = (
    await Promise.all(
      blockedPaths.map(async (path) => ({
        path,
        exists: await pathExists(path),
      })),
    )
  ).filter((item) => item.exists);
  if (existing.length > 0) {
    throw new Error(
      `OpenAI voice attempt 1 is not pristine: ${existing.map((item) => item.path).join(", ")}`,
    );
  }

  if (mode === "--dry-run") {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          apiRequests: 0,
          authorizedApiRequests: 1,
          model,
          voice,
          inputCharacters: input.length,
          targetDurationSeconds,
          authorizationCapUsd,
          sourceVideoSha256: sha256Hex(source.video),
          sourceFingerprint: source.currentFingerprint.value,
          disclosureRequired: true,
        },
        null,
        2,
      ),
    );
    return;
  }

  verifyAuthorization();
  const lock = await open(lockPath, "wx");
  await lock.writeFile(
    `${JSON.stringify({ attempt: 1, model, voice, startedAtUtc: new Date().toISOString() }, null, 2)}\n`,
    "utf8",
  );
  await lock.close();

  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    maxRetries: 0,
    timeout: 120_000,
  });
  const speech = await client.audio.speech.create({
    model,
    voice,
    input,
    instructions,
    response_format: "wav",
    speed: 0.9,
  });
  const rawNarration = Buffer.from(await speech.arrayBuffer());
  await writeFile(rawNarrationPath, rawNarration, { flag: "wx" });
  const rawDurationSeconds = wavDurationSeconds(rawNarration);
  if (rawDurationSeconds < 120 || rawDurationSeconds > 240) {
    throw new Error(
      `The one OpenAI narration response was ${rawDurationSeconds.toFixed(1)}s, outside the safe 120–240s processing window.`,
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
    throw new Error(
      "The OpenAI-voiced replacement MP4 failed local inspection.",
    );
  }

  const [metadata, voiceScript, captureScript] = await Promise.all([
    stat(temporaryVideoPath),
    readFile(join(root, "scripts", "render-openai-voice.ts")),
    readFile(join(root, "scripts", "capture-demo-video.ts")),
  ]);
  const completedAtUtc = new Date().toISOString();
  const nextManifest = {
    captureVersion: "private-narrated-demo-v2-openai-voice",
    generatedBy: "npm run voice:openai -- --confirm-authorized",
    generatedFrom: source.manifest.generatedFrom,
    syntheticOnly: true,
    liveRouteRequests: 0,
    sourceFingerprint: source.currentFingerprint,
    captureScriptSha256: sha256Hex(captureScript),
    voiceScriptSha256: sha256Hex(voiceScript),
    narration: {
      engine: "openai-speech-api",
      model,
      voice,
      aiGenerated: true,
      disclosureRequired: true,
      apiRequests: 1,
      inputCharacters: input.length,
      rawDurationSeconds: Number(rawDurationSeconds.toFixed(3)),
      targetDurationSeconds,
      inputSha256: sha256Hex(Buffer.from(input)),
      scriptSha256: sha256Hex(script),
      instructionsSha256: sha256Hex(Buffer.from(instructions)),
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
    status: "succeeded",
    completedAtUtc,
    apiRequests: 1,
    model,
    voice,
    inputCharacters: input.length,
    rawDurationSeconds: Number(rawDurationSeconds.toFixed(3)),
    finalDurationSeconds: replacementInspection.durationSeconds,
    authorizationCapUsd,
    providerUsageReturned: false,
    exactCostAvailable: false,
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
    throw new Error(`OpenAI voice artifact swap failed. ${rollbackSummary}`, {
      cause: error,
    });
  }

  console.log(
    `Replaced the local narration with one OpenAI Speech request using ${model}/${voice}; final video is ${replacementInspection.durationSeconds.toFixed(1)}s.`,
  );
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
