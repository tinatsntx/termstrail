import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { format } from "prettier";

import { runOfflineEvaluation } from "../src/evaluation/runner";

async function main() {
  const reportPath = path.resolve("public/evaluation-results.json");
  const report = await runOfflineEvaluation();
  const serialized = await format(JSON.stringify(report), { parser: "json" });

  if (process.argv.includes("--write")) {
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(reportPath, serialized, "utf8");
    process.stdout.write(
      `Wrote ${report.fixtureCount}-fixture report to ${reportPath}\n`,
    );
  } else if (process.argv.includes("--check")) {
    let committed: string;
    try {
      committed = await readFile(reportPath, "utf8");
    } catch {
      throw new Error(
        "The committed evaluation report is missing. Run npm run eval:write.",
      );
    }
    if (committed !== serialized) {
      throw new Error(
        "The committed evaluation report is stale. Run npm run eval:write and review the measured changes.",
      );
    }
    process.stdout.write(
      `Verified ${report.fixtureCount} offline fixtures; committed metrics are current.\n`,
    );
  } else {
    process.stdout.write(serialized);
  }
}

void main();
