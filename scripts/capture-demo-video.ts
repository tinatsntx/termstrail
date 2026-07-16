import { spawn, spawnSync } from "node:child_process";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

import { chromium, type Page } from "playwright";

import {
  createSubmissionSourceFingerprint,
  sha256Hex,
} from "./submission-fingerprint";
import { inspectMp4 } from "./video-artifact";

const root = process.cwd();
const port = Number(process.env.TERMS_TRAIL_VIDEO_PORT ?? "3107");
const baseUrl = `http://127.0.0.1:${port}`;
const outputDirectory = join(root, "public", "submission");
const videoPath = join(outputDirectory, "termstrail-demo-draft.mp4");
const manifestPath = join(outputDirectory, "video-manifest.json");
const targetDurationSeconds = 178;
const nextEntrypoint = join(
  root,
  "node_modules",
  "next",
  "dist",
  "bin",
  "next",
);

interface NarratedScene {
  startSeconds: number;
  endSeconds: number;
  narration: string;
}

interface TimedAction {
  at: number;
  run(): Promise<void>;
}

const pause = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

function runCommand(command: string, args: string[]) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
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
    { encoding: "utf8", windowsHide: true },
  );
  const discovered = result.status === 0 ? result.stdout.trim() : "";
  if (!discovered) {
    throw new Error(
      "Set TERMS_TRAIL_FFMPEG_PATH to a full FFmpeg build before capturing the narrated video.",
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
  return minutes * 60 + remainder;
}

async function readScenes() {
  const script = await readFile(join(root, "docs", "VIDEO_SCRIPT.md"), "utf8");
  const scenes: NarratedScene[] = [];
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
  return scenes;
}

function wavDurationSeconds(data: Buffer) {
  if (
    data.toString("ascii", 0, 4) !== "RIFF" ||
    data.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new Error("Windows narration did not produce a valid WAV file.");
  }

  let offset = 12;
  let byteRate = 0;
  let dataBytes = 0;
  while (offset + 8 <= data.length) {
    const id = data.toString("ascii", offset, offset + 4);
    const size = data.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (id === "fmt " && size >= 12) byteRate = data.readUInt32LE(payload + 8);
    if (id === "data") dataBytes = size;
    offset = payload + size + (size % 2);
  }
  if (byteRate <= 0 || dataBytes <= 0) {
    throw new Error("Windows narration WAV is missing audio metadata.");
  }
  return dataBytes / byteRate;
}

function atempoFilters(factor: number) {
  const filters: string[] = [];
  let remaining = factor;
  while (remaining > 2) {
    filters.push("atempo=2");
    remaining /= 2;
  }
  if (remaining > 1.001) filters.push(`atempo=${remaining.toFixed(6)}`);
  return filters;
}

async function renderNarration(
  scenes: NarratedScene[],
  temporaryDirectory: string,
  ffmpeg: string,
) {
  const powershellScript = join(temporaryDirectory, "speak.ps1");
  await writeFile(
    powershellScript,
    `param([string]$TextPath, [string]$OutputPath)\nAdd-Type -AssemblyName System.Speech\n$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer\ntry {\n  $synth.Rate = 0\n  $synth.Volume = 100\n  $voice = $synth.Voice.Name\n  $synth.SetOutputToWaveFile($OutputPath)\n  $synth.Speak([System.IO.File]::ReadAllText($TextPath, [System.Text.Encoding]::UTF8))\n  Write-Output $voice\n} finally {\n  $synth.Dispose()\n}\n`,
    "utf8",
  );

  const scale = targetDurationSeconds / 180;
  const adjustedFiles: string[] = [];
  let voice = "Windows SAPI default voice";

  for (const [index, scene] of scenes.entries()) {
    const textPath = join(temporaryDirectory, `scene-${index}.txt`);
    const rawPath = join(temporaryDirectory, `scene-${index}-raw.wav`);
    const adjustedPath = join(temporaryDirectory, `scene-${index}.wav`);
    await writeFile(textPath, scene.narration, "utf8");
    const voiceOutput = runCommand("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      powershellScript,
      textPath,
      rawPath,
    ]);
    if (voiceOutput) voice = voiceOutput.split(/\r?\n/).at(-1) ?? voice;

    const rawDuration = wavDurationSeconds(await readFile(rawPath));
    const target = (scene.endSeconds - scene.startSeconds) * scale;
    const maximumVoiceDuration = Math.max(1, target - 0.75);
    const tempo =
      rawDuration > maximumVoiceDuration
        ? rawDuration / maximumVoiceDuration
        : 1;
    const filters = [
      ...atempoFilters(tempo),
      `apad=pad_dur=${target.toFixed(3)}`,
    ];
    runCommand(ffmpeg, [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      rawPath,
      "-af",
      filters.join(","),
      "-t",
      target.toFixed(3),
      "-ar",
      "44100",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      adjustedPath,
    ]);
    adjustedFiles.push(adjustedPath);
  }

  const listPath = join(temporaryDirectory, "narration-files.txt");
  await writeFile(
    listPath,
    adjustedFiles
      .map(
        (path) =>
          `file '${path.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`,
      )
      .join("\n") + "\n",
    "utf8",
  );
  const narrationPath = join(temporaryDirectory, "narration.wav");
  runCommand(ffmpeg, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listPath,
    "-c:a",
    "pcm_s16le",
    narrationPath,
  ]);
  return { narrationPath, voice };
}

async function waitForServer(
  server: ReturnType<typeof spawn>,
  output: () => string,
) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Video server exited early.\n${output()}`);
    }
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {
      // The production server is still starting.
    }
    await pause(250);
  }
  throw new Error(`Video server did not become ready.\n${output()}`);
}

async function playScene(
  page: Page,
  durationSeconds: number,
  actions: TimedAction[] = [],
) {
  const startedAt = Date.now();
  for (const action of [...actions].sort((left, right) => left.at - right.at)) {
    const target = durationSeconds * 1_000 * action.at;
    await pause(Math.max(0, target - (Date.now() - startedAt)));
    await action.run();
  }
  await pause(Math.max(0, durationSeconds * 1_000 - (Date.now() - startedAt)));
}

async function recordDemo(
  scenes: NarratedScene[],
  temporaryDirectory: string,
  liveRequests: string[],
) {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      permissions: ["clipboard-read", "clipboard-write"],
      recordVideo: {
        dir: join(temporaryDirectory, "recordings"),
        size: { width: 1440, height: 1000 },
      },
    });
    const page = await context.newPage();
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/live-")) {
        liveRequests.push(request.url());
      }
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    const scale = targetDurationSeconds / 180;
    const duration = (index: number) =>
      (scenes[index]!.endSeconds - scenes[index]!.startSeconds) * scale;

    await playScene(page, duration(0), [
      {
        at: 0.7,
        run: async () => {
          await page
            .getByRole("button", { name: "Open the Ridgeway sample" })
            .click();
          await page
            .getByRole("region", { name: "Current trail result" })
            .waitFor();
        },
      },
    ]);
    await playScene(page, duration(1));
    await playScene(page, duration(2), [
      {
        at: 0.05,
        run: () => page.locator(".calculation-card").scrollIntoViewIfNeeded(),
      },
      {
        at: 0.65,
        run: () =>
          page
            .getByRole("region", { name: "Current trail result" })
            .scrollIntoViewIfNeeded(),
      },
    ]);
    await playScene(page, duration(3), [
      {
        at: 0.05,
        run: async () => {
          await page
            .getByRole("button", { name: "$2,220 is not itemized" })
            .click();
        },
      },
      {
        at: 0.55,
        run: async () => {
          await page
            .getByRole("button", {
              name: "APR is missing from the payment illustration",
            })
            .click();
        },
      },
    ]);
    await playScene(page, duration(4), [
      {
        at: 0.05,
        run: () =>
          page
            .getByRole("region", { name: "Next clarification" })
            .scrollIntoViewIfNeeded(),
      },
      {
        at: 0.55,
        run: async () => {
          await page
            .getByRole("button", { name: "Copy clarification request" })
            .click();
        },
      },
    ]);
    await playScene(page, duration(5), [
      {
        at: 0.05,
        run: async () => {
          const button = page.getByRole("button", {
            name: "Add fictional dealer response",
          });
          await button.scrollIntoViewIfNeeded();
          await button.click();
          await page
            .getByText("Response added · Trail recalculated", { exact: true })
            .waitFor();
        },
      },
    ]);
    await playScene(page, duration(6), [
      {
        at: 0.05,
        run: () =>
          page
            .getByRole("region", { name: "Revision 2 changes" })
            .scrollIntoViewIfNeeded(),
      },
      {
        at: 0.55,
        run: async () => {
          await page
            .getByRole("group", { name: "Changed findings", exact: true })
            .getByRole("button", { name: "$599 payment changed to $629" })
            .click();
        },
      },
    ]);
    await playScene(page, duration(7), [
      {
        at: 0.02,
        run: async () => {
          await page
            .getByRole("button", { name: "Evaluation · 20 fixtures" })
            .click();
          await page.getByRole("dialog").waitFor();
        },
      },
      {
        at: 0.5,
        run: () =>
          page
            .getByRole("heading", { name: "Known failure" })
            .scrollIntoViewIfNeeded(),
      },
      {
        at: 0.72,
        run: async () => {
          const evaluation = page.getByRole("dialog");
          await evaluation.getByText("Inspect recorded hero proof").click();
          await evaluation
            .getByText("Recorded GPT-5.6 hero passed")
            .scrollIntoViewIfNeeded();
        },
      },
    ]);
    await playScene(page, duration(8), [
      {
        at: 0.02,
        run: async () => {
          await page.getByRole("button", { name: "Close evaluation" }).click();
          await page.locator(".app-footer").scrollIntoViewIfNeeded();
        },
      },
    ]);

    const video = page.video();
    await context.close();
    if (!video)
      throw new Error("Playwright did not produce a screen recording.");
    const rawVideoPath = join(temporaryDirectory, "termstrail-demo.webm");
    await video.saveAs(rawVideoPath);
    return rawVideoPath;
  } finally {
    await browser.close();
  }
}

async function main() {
  await access(join(root, ".next", "BUILD_ID")).catch(() => {
    throw new Error("Run `npm run build` before capturing the narrated video.");
  });
  if (process.platform !== "win32") {
    throw new Error(
      "The private narration renderer currently requires local Windows SAPI. The checked MP4 remains portable.",
    );
  }

  await mkdir(join(root, "work"), { recursive: true });
  await mkdir(outputDirectory, { recursive: true });
  const temporaryDirectory = await mkdtemp(join(root, "work", "demo-video-"));
  const ffmpeg = await findFfmpeg();
  const scenes = await readScenes();
  const { narrationPath, voice } = await renderNarration(
    scenes,
    temporaryDirectory,
    ffmpeg,
  );

  let serverOutput = "";
  const server = spawn(
    process.execPath,
    [
      nextEntrypoint,
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      cwd: root,
      env: { ...process.env, CI: "1", TERMS_TRAIL_LIVE_AI: "0" },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  server.stdout?.on("data", (chunk) => {
    serverOutput += chunk.toString();
  });
  server.stderr?.on("data", (chunk) => {
    serverOutput += chunk.toString();
  });

  try {
    await waitForServer(server, () => serverOutput);
    const liveRequests: string[] = [];
    const rawVideoPath = await recordDemo(
      scenes,
      temporaryDirectory,
      liveRequests,
    );
    if (liveRequests.length > 0) {
      throw new Error(
        `Video capture unexpectedly called the live route: ${liveRequests.join(", ")}`,
      );
    }

    await rm(videoPath, { force: true });
    runCommand(ffmpeg, [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      rawVideoPath,
      "-i",
      narrationPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-t",
      String(targetDurationSeconds),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "24",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      videoPath,
    ]);

    const [video, videoMetadata, narrationScript, captureScript] =
      await Promise.all([
        readFile(videoPath),
        stat(videoPath),
        readFile(join(root, "docs", "VIDEO_SCRIPT.md")),
        readFile(join(root, "scripts", "capture-demo-video.ts")),
      ]);
    const inspection = inspectMp4(video);
    const sourceFingerprint = await createSubmissionSourceFingerprint(root);
    const ffmpegVersion = runCommand(ffmpeg, ["-version"]).split(/\r?\n/)[0];
    await writeFile(
      manifestPath,
      `${JSON.stringify(
        {
          captureVersion: "private-narrated-demo-v1",
          generatedBy: "npm run capture:video",
          generatedFrom: "fresh production build",
          syntheticOnly: true,
          liveRouteRequests: 0,
          sourceFingerprint,
          captureScriptSha256: sha256Hex(captureScript),
          narration: {
            engine: "local-windows-sapi",
            voice,
            scriptSha256: sha256Hex(narrationScript),
          },
          encoder: ffmpegVersion,
          asset: {
            filename: "termstrail-demo-draft.mp4",
            width: inspection.width,
            height: inspection.height,
            durationSeconds: inspection.durationSeconds,
            bytes: videoMetadata.size,
            sha256: sha256Hex(video),
            hasVideo: inspection.hasVideo,
            hasAudio: inspection.hasAudio,
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    console.log(
      `Captured a ${inspection.durationSeconds.toFixed(1)}s private narrated synthetic demo with 0 live requests.`,
    );
  } finally {
    server.kill();
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
