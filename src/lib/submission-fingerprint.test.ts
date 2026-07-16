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
        mkdir(join(root, "evals", "live"), { recursive: true }),
        mkdir(join(root, "evals", "live", "provenance"), {
          recursive: true,
        }),
        mkdir(join(root, "evals", "live", "fixtures"), {
          recursive: true,
        }),
        mkdir(join(root, "src", "app"), { recursive: true }),
        mkdir(join(root, "public"), { recursive: true }),
        mkdir(join(root, "scripts"), { recursive: true }),
      ]);
      await Promise.all([
        writeFile(join(root, ".nvmrc"), "24.12.0\n"),
        writeFile(
          join(root, "evals", "live", "qualification-summary.json"),
          "{}\n",
        ),
        writeFile(
          join(root, "evals", "live", "recorded-hero-result.json"),
          "{}\n",
        ),
        writeFile(
          join(root, "evals", "live", "provenance", "request-contract.json"),
          '{"version":1}\n',
        ),
        writeFile(join(root, "next.config.ts"), "export default {};\n"),
        writeFile(join(root, "package.json"), "{}\n"),
        writeFile(join(root, "package-lock.json"), "{}\n"),
        writeFile(join(root, "public", "evaluation-results.json"), "{}\n"),
        writeFile(
          join(root, "public", "termstrail-logo-source.png"),
          "synthetic logo bytes\n",
        ),
        writeFile(
          join(root, "requirements-live-fixtures.txt"),
          "Pillow==12.2.0\n",
        ),
        writeFile(join(root, "scripts", "capture-submission.ts"), "capture\n"),
        writeFile(
          join(root, "scripts", "generate-live-qualification-fixtures.py"),
          "# fixture generator\n",
        ),
        writeFile(
          join(root, "scripts", "live-correction-check.ts"),
          "correction\n",
        ),
        writeFile(join(root, "scripts", "live-qualification.ts"), "qualify\n"),
        writeFile(
          join(root, "scripts", "materialize-live-correction.ts"),
          "materialize correction\n",
        ),
        writeFile(
          join(root, "scripts", "materialize-live-qualification.ts"),
          "materialize\n",
        ),
        writeFile(
          join(root, "scripts", "submission-fingerprint.ts"),
          "fingerprint\n",
        ),
        writeFile(
          join(root, "scripts", "write-v3-correction-contract.ts"),
          "write correction contract\n",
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
      expect(buildChanged.files).toContain(
        "evals/live/recorded-hero-result.json",
      );

      await writeFile(
        join(root, "evals", "live", "fixtures", "synthetic-source.txt"),
        "fixture evidence\n",
      );
      const fixtureChanged = await createSubmissionSourceFingerprint(root);
      expect(fixtureChanged.value).not.toBe(buildChanged.value);
      expect(fixtureChanged.files).toContain(
        "evals/live/fixtures/synthetic-source.txt",
      );

      await writeFile(
        join(root, "evals", "live", "provenance", "request-contract.json"),
        '{"version":2}\n',
      );
      const provenanceChanged = await createSubmissionSourceFingerprint(root);
      expect(provenanceChanged.value).not.toBe(fixtureChanged.value);
      expect(provenanceChanged.files).toContain(
        "evals/live/provenance/request-contract.json",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
