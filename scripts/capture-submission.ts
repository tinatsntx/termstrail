import { spawn } from "node:child_process";
import { access, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { chromium, type Page } from "playwright";

import {
  createSubmissionSourceFingerprint,
  sha256Hex,
} from "./submission-fingerprint";

const root = process.cwd();
const port = Number(process.env.TERMS_TRAIL_CAPTURE_PORT ?? "3106");
const baseUrl = `http://127.0.0.1:${port}`;
const outputDirectory = join(root, "public", "submission");
const nextEntrypoint = join(
  root,
  "node_modules",
  "next",
  "dist",
  "bin",
  "next",
);
const submissionAssets = [
  "01-landing.png",
  "02-initial-trail.png",
  "03-source-evidence.png",
  "04-revised-trail.png",
  "05-evaluation.png",
  "06-mobile-sample.png",
  "07-mobile-evaluation.png",
] as const;

const pause = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

async function waitForServer(
  server: ReturnType<typeof spawn>,
  output: () => string,
) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Capture server exited early.\n${output()}`);
    }

    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await pause(250);
  }

  throw new Error(`Capture server did not become ready.\n${output()}`);
}

async function preparePage(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addStyleTag({
    content:
      "*, *::before, *::after { animation: none !important; transition: none !important; }",
  });
}

async function capture(page: Page, filename: string, fullPage = false) {
  await page.screenshot({
    path: join(outputDirectory, filename),
    fullPage,
    animations: "disabled",
  });
}

async function main() {
  await access(join(root, ".next", "BUILD_ID")).catch(() => {
    throw new Error("Run `npm run build` before capturing submission assets.");
  });
  await mkdir(outputDirectory, { recursive: true });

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
      env: {
        ...process.env,
        CI: "1",
        TERMS_TRAIL_LIVE_AI: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  server.stdout?.on("data", (chunk) => {
    serverOutput += chunk.toString();
  });
  server.stderr?.on("data", (chunk) => {
    serverOutput += chunk.toString();
  });

  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    await waitForServer(server, () => serverOutput);
    browser = await chromium.launch({ headless: true });
    const liveRequests: string[] = [];
    const observeLiveRequests = (page: Page) => {
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith("/api/live-")) {
          liveRequests.push(request.url());
        }
      });
    };

    const desktop = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
    });
    observeLiveRequests(desktop);
    await desktop.goto(baseUrl, { waitUntil: "networkidle" });
    await preparePage(desktop);
    await capture(desktop, "01-landing.png");

    await desktop
      .getByRole("button", { name: "Open the Ridgeway sample" })
      .click();
    await desktop
      .getByRole("region", { name: "Current trail result" })
      .waitFor();
    await desktop.evaluate(() => window.scrollTo(0, 0));
    await capture(desktop, "02-initial-trail.png");

    await desktop
      .getByRole("button", {
        name: "APR is missing from the payment illustration",
      })
      .click();
    await desktop.getByText("Related source", { exact: true }).waitFor();
    await capture(desktop, "03-source-evidence.png");

    await desktop
      .getByRole("button", { name: "Add fictional dealer response" })
      .click();
    await desktop
      .getByText("Response added · Trail recalculated", { exact: true })
      .waitFor();
    await desktop.evaluate(() => window.scrollTo(0, 0));
    await capture(desktop, "04-revised-trail.png");

    await desktop
      .getByRole("button", { name: "Evaluation · 20 fixtures" })
      .click();
    const desktopEvaluation = desktop.getByRole("dialog");
    await desktopEvaluation.waitFor();
    await desktopEvaluation.getByText("Inspect recorded hero proof").click();
    await desktopEvaluation
      .getByText("Recorded GPT-5.6 hero passed")
      .scrollIntoViewIfNeeded();
    await pause(500);
    await capture(desktop, "05-evaluation.png");

    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
    });
    observeLiveRequests(mobile);
    await mobile.goto(baseUrl, { waitUntil: "networkidle" });
    await preparePage(mobile);
    await mobile
      .getByRole("button", { name: "Open the Ridgeway sample" })
      .click();
    await mobile.evaluate(() => window.scrollTo(0, 0));
    await capture(mobile, "06-mobile-sample.png");

    await mobile
      .getByRole("button", { name: "Evaluation · 20 fixtures" })
      .click();
    await mobile.getByRole("dialog").waitFor();
    await capture(mobile, "07-mobile-evaluation.png");

    if (liveRequests.length > 0) {
      throw new Error(
        `Submission capture unexpectedly called the live route: ${liveRequests.join(", ")}`,
      );
    }

    const sourceFingerprint = await createSubmissionSourceFingerprint(root);
    const assets = await Promise.all(
      submissionAssets.map(async (filename) => {
        const path = join(outputDirectory, filename);
        const [data, metadata] = await Promise.all([
          readFile(path),
          stat(path),
        ]);
        return {
          filename,
          width: data.readUInt32BE(16),
          height: data.readUInt32BE(20),
          bytes: metadata.size,
          sha256: sha256Hex(data),
        };
      }),
    );
    await writeFile(
      join(outputDirectory, "manifest.json"),
      `${JSON.stringify(
        {
          captureVersion: "submission-gallery-v1",
          generatedBy: "npm run capture:submission",
          generatedFrom: "fresh production build",
          syntheticOnly: true,
          liveRouteRequests: 0,
          sourceFingerprint,
          assets,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    console.log(
      "Captured 7 deterministic synthetic screenshots and a source-freshness manifest with 0 live requests.",
    );
  } finally {
    await browser?.close();
    server.kill();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
