import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export function sha256Hex(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

export function sortObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortObjectKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [
          key,
          sortObjectKeys((value as Record<string, unknown>)[key]),
        ]),
    );
  }
  return value;
}

export function canonicalJson(value: unknown) {
  return JSON.stringify(sortObjectKeys(value));
}

export async function fingerprintExactFiles(root: string, paths: string[]) {
  const files = [];
  const digest = createHash("sha256");
  for (const path of [...paths].sort()) {
    const bytes = await readFile(join(root, path));
    const sha256 = sha256Hex(bytes);
    files.push({ path, sha256 });
    digest.update(path);
    digest.update("\0");
    digest.update(bytes);
    digest.update("\0");
  }
  return {
    algorithm: "sha256" as const,
    aggregate: digest.digest("hex"),
    construction:
      "Sort paths with JavaScript Array.sort(); for each path hash UTF-8 path bytes, one NUL byte, exact file bytes, and one NUL byte.",
    files,
  };
}
