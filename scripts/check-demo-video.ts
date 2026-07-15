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

async function main() {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    captureVersion?: string;
    generatedBy?: string;
    syntheticOnly?: boolean;
    liveRouteRequests?: number;
    narration?: { engine?: string; scriptSha256?: string };
    sourceFingerprint?: {
      algorithm?: string;
      value?: string;
      files?: string[];
    };
    captureScriptSha256?: string;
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
  const [video, metadata, narrationScript, captureScript] = await Promise.all([
    readFile(videoPath),
    stat(videoPath),
    readFile(join(root, "docs", "VIDEO_SCRIPT.md")),
    readFile(join(root, "scripts", "capture-demo-video.ts")),
  ]);
  const inspection = inspectMp4(video);
  const currentSourceFingerprint =
    await createSubmissionSourceFingerprint(root);

  if (
    manifest.captureVersion !== "private-narrated-demo-v1" ||
    manifest.generatedBy !== "npm run capture:video" ||
    manifest.syntheticOnly !== true ||
    manifest.liveRouteRequests !== 0 ||
    manifest.narration?.engine !== "local-windows-sapi" ||
    manifest.narration.scriptSha256 !== sha256Hex(narrationScript) ||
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
      "The private narrated demo is stale, incomplete, or outside the 2:45–3:00 submission window. Run `npm run capture:video`.",
    );
  }

  console.log(
    `Verified a ${inspection.durationSeconds.toFixed(1)}s source-fresh synthetic MP4 with audio, video, and 0 live requests.`,
  );
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
