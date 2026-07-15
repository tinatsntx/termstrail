import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import {
  createSubmissionSourceFingerprint,
  sha256Hex,
} from "./submission-fingerprint";

const root = process.cwd();

const expectedScreenshots = [
  ["01-landing.png", 1440, 1000],
  ["02-initial-trail.png", 1440, 1000],
  ["03-source-evidence.png", 1440, 1000],
  ["04-revised-trail.png", 1440, 1000],
  ["05-evaluation.png", 1440, 1000],
  ["06-mobile-sample.png", 390, 844],
  ["07-mobile-evaluation.png", 390, 844],
] as const;

const requiredDocuments = [
  "docs/ARCHITECTURE.md",
  "docs/ASSET_MANIFEST.md",
  "docs/CHATGPT_SITE_CONTENT.md",
  "docs/SUBMISSION_CHECKLIST.md",
  "docs/SUBMISSION_PACKAGE.md",
  "docs/VIDEO_SCRIPT.md",
] as const;

const linkedDocuments = ["README.md", ...requiredDocuments] as const;

async function main() {
  const manifest = JSON.parse(
    await readFile(join(root, "public", "submission", "manifest.json"), "utf8"),
  ) as {
    captureVersion?: string;
    syntheticOnly?: boolean;
    liveRouteRequests?: number;
    sourceFingerprint?: {
      algorithm?: string;
      value?: string;
      files?: string[];
    };
    assets?: Array<{
      filename: string;
      width: number;
      height: number;
      bytes: number;
      sha256: string;
    }>;
  };
  const currentSourceFingerprint =
    await createSubmissionSourceFingerprint(root);
  if (
    manifest.captureVersion !== "submission-gallery-v1" ||
    manifest.syntheticOnly !== true ||
    manifest.liveRouteRequests !== 0 ||
    manifest.sourceFingerprint?.algorithm !== "sha256" ||
    manifest.sourceFingerprint.value !== currentSourceFingerprint.value ||
    JSON.stringify(manifest.sourceFingerprint.files) !==
      JSON.stringify(currentSourceFingerprint.files)
  ) {
    throw new Error(
      "Submission screenshots are stale or lack synthetic, zero-live-call provenance. Run `npm run capture:submission`.",
    );
  }

  const manifestAssets = new Map(
    manifest.assets?.map((asset) => [asset.filename, asset]) ?? [],
  );
  if (manifestAssets.size !== expectedScreenshots.length) {
    throw new Error("Submission manifest does not list exactly seven assets.");
  }

  for (const [filename, expectedWidth, expectedHeight] of expectedScreenshots) {
    const path = join(root, "public", "submission", filename);
    const [data, metadata] = await Promise.all([readFile(path), stat(path)]);
    const isPng = data
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const width = data.readUInt32BE(16);
    const height = data.readUInt32BE(20);
    const manifestAsset = manifestAssets.get(filename);
    if (
      !isPng ||
      width !== expectedWidth ||
      height !== expectedHeight ||
      metadata.size < 10_000 ||
      !manifestAsset ||
      manifestAsset.width !== width ||
      manifestAsset.height !== height ||
      manifestAsset.bytes !== metadata.size ||
      manifestAsset.sha256 !== sha256Hex(data)
    ) {
      throw new Error(
        `${filename} is not the expected ${expectedWidth}x${expectedHeight} non-empty PNG.`,
      );
    }
  }

  for (const document of requiredDocuments) {
    const contents = await readFile(join(root, document), "utf8");
    if (contents.trim().length < 100) {
      throw new Error(`${document} is missing or incomplete.`);
    }
  }

  for (const document of linkedDocuments) {
    const absoluteDocument = join(root, document);
    const contents = await readFile(absoluteDocument, "utf8");
    const links = contents.matchAll(
      /\[[^\]]*\]\((?!https?:\/\/)([^)#]+)(?:#[^)]+)?\)/g,
    );
    for (const match of links) {
      const target = match[1];
      if (!target) continue;
      await stat(
        resolve(dirname(absoluteDocument), decodeURIComponent(target)),
      ).catch(() => {
        throw new Error(`${document} links to missing local path ${target}.`);
      });
    }
  }

  const evaluation = JSON.parse(
    await readFile(join(root, "public", "evaluation-results.json"), "utf8"),
  ) as { fixtureCount?: number; liveCalls?: number; knownFailures?: string[] };
  if (
    evaluation.fixtureCount !== 20 ||
    evaluation.liveCalls !== 0 ||
    evaluation.knownFailures?.length !== 1
  ) {
    throw new Error(
      "Submission evaluation must retain 20 fixtures, 0 live calls, and the visible known failure.",
    );
  }

  console.log(
    "Verified 7 source-fresh submission screenshots, 6 submission documents, local links, and the 20-fixture offline report.",
  );
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
