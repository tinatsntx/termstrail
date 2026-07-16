import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const supplementalSourceFiles = [
  ".nvmrc",
  "next.config.ts",
  "package.json",
  "package-lock.json",
  "public/evaluation-results.json",
  "public/termstrail-logo-source.png",
  "requirements-live-fixtures.txt",
  "scripts/capture-submission.ts",
  "scripts/generate-live-qualification-fixtures.py",
  "scripts/live-correction-check.ts",
  "scripts/live-qualification.ts",
  "scripts/materialize-live-correction.ts",
  "scripts/materialize-live-qualification.ts",
  "scripts/submission-fingerprint.ts",
  "scripts/write-v3-correction-contract.ts",
  "tsconfig.json",
] as const;

async function listFilesRecursively(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursively(path)));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

export function sha256Hex(data: Uint8Array | string) {
  return createHash("sha256").update(data).digest("hex");
}

export async function createSubmissionSourceFingerprint(root: string) {
  const absoluteFiles = [
    ...(await listFilesRecursively(join(root, "src"))),
    ...(await listFilesRecursively(join(root, "evals", "live"))),
    ...supplementalSourceFiles.map((path) => join(root, path)),
  ];
  const files = absoluteFiles
    .map((path) => relative(root, path).replaceAll("\\", "/"))
    .sort();
  const hash = createHash("sha256");

  for (const file of files) {
    hash.update(file);
    hash.update("\0");
    hash.update(await readFile(join(root, file)));
    hash.update("\0");
  }

  return {
    algorithm: "sha256" as const,
    value: hash.digest("hex"),
    files,
  };
}
