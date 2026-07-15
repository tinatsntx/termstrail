import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createSubmissionSourceFingerprint } from "../../scripts/submission-fingerprint";

describe("submission gallery source fingerprint", () => {
  it("is stable for unchanged input and changes with app or build source", async () => {
    const root = await mkdtemp(join(tmpdir(), "termstrail-fingerprint-"));
    try {
      await Promise.all([
        mkdir(join(root, "src", "app"), { recursive: true }),
        mkdir(join(root, "public"), { recursive: true }),
        mkdir(join(root, "scripts"), { recursive: true }),
      ]);
      await Promise.all([
        writeFile(join(root, ".nvmrc"), "24.12.0\n"),
        writeFile(join(root, "next.config.ts"), "export default {};\n"),
        writeFile(join(root, "package.json"), "{}\n"),
        writeFile(join(root, "package-lock.json"), "{}\n"),
        writeFile(join(root, "public", "evaluation-results.json"), "{}\n"),
        writeFile(join(root, "scripts", "capture-submission.ts"), "capture\n"),
        writeFile(
          join(root, "scripts", "submission-fingerprint.ts"),
          "fingerprint\n",
        ),
        writeFile(join(root, "src", "app", "page.tsx"), "before\n"),
        writeFile(join(root, "tsconfig.json"), "{}\n"),
      ]);

      const first = await createSubmissionSourceFingerprint(root);
      const unchanged = await createSubmissionSourceFingerprint(root);
      expect(unchanged).toEqual(first);

      await writeFile(join(root, "src", "app", "page.tsx"), "after\n");
      const changed = await createSubmissionSourceFingerprint(root);
      expect(changed.value).not.toBe(first.value);
      expect(changed.files).toContain("src/app/page.tsx");

      await writeFile(join(root, "src", "app", "page.tsx"), "before\n");
      await writeFile(
        join(root, "next.config.ts"),
        "export default { poweredByHeader: false };\n",
      );
      const buildChanged = await createSubmissionSourceFingerprint(root);
      expect(buildChanged.value).not.toBe(first.value);
      expect(buildChanged.files).toContain("next.config.ts");
      expect(buildChanged.files).toContain("tsconfig.json");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
