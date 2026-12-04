#!/usr/bin/env node
/**
 * ReelCraft Setup — bootstraps .env, HyperFrames browser, managed yt-dlp, and optional OpenCV vision venv.
 * Usage:
 *   npm run setup                  (defaults: .env + browser + yt-dlp)
 *   npm run setup -- --full        (.env + browser + yt-dlp + OpenCV YuNet venv)
 *   npm run setup -- --yt-dlp      (install/update repo-managed yt-dlp only)
 *   npm run setup -- --vision      (OpenCV YuNet venv only)
 *   npm run setup -- --cloud-only  (.env template only, skip heavy local installs)
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectOnboardingState } from "./lib/onboarding.mjs";
import { maybePrintTelemetryNotice, trackEvent } from "./lib/telemetry.mjs";
import { ensureYtDlp } from "./lib/ytdlp.mjs";

const startedAt = Date.now();
let ytFailed = false;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const cloudOnly = args.has("--cloud-only");
const ytDlpOnly = args.has("--yt-dlp") && !args.has("--full") && !args.has("--vision");
const visionOnly = args.has("--vision") && !args.has("--full") && !args.has("--yt-dlp");
const installVision = args.has("--full") || args.has("--vision");
const installBrowser = !visionOnly && !ytDlpOnly;
const installYtDlp = !visionOnly && !args.has("--skip-ytdlp");

function run(cmd, argv) {
  console.log(`> ${cmd} ${argv.join(" ")}`);
  const r = spawnSync(cmd, argv, { stdio: "inherit", cwd: ROOT });
  if (r.status !== 0) process.exit(r.status || 1);
}

if (!existsSync(path.join(ROOT, ".env")) && existsSync(path.join(ROOT, ".env.example"))) {
  copyFileSync(path.join(ROOT, ".env.example"), path.join(ROOT, ".env"));
  console.log("Created .env from .env.example");
}

if (cloudOnly) {
  console.log("Cloud-only setup complete. Add GROQ_API_KEY to .env or open cloud/reelcraft_colab.ipynb.");
  process.exit(0);
}

if (installBrowser) {
  console.log("Ensuring HyperFrames Chrome Headless Shell...");
  run("npx", ["hyperframes", "browser", "ensure"]);
}

if (installYtDlp) {
  console.log("Ensuring repo-managed yt-dlp...");
  const yt = await ensureYtDlp(ROOT, { update: args.has("--yt-dlp") });
  if (yt.ok) {
    console.log(`yt-dlp ready (${yt.source}, ${yt.version}): ${yt.bin}`);
  } else {
    ytFailed = true;
    console.warn(`⚠ Could not install yt-dlp automatically (${yt.error}). You can retry with \`npm run setup -- --yt-dlp\`.`);
  }
}

if (installVision) {
  const venvDir = path.join(ROOT, ".venv-vision");
  if (!existsSync(venvDir)) {
    run("python3", ["-m", "venv", venvDir]);
  }
  const pip = path.join(venvDir, "bin", "pip");
  run(pip, ["install", "--quiet", "opencv-python-headless", "numpy"]);
  console.log("Vision stack ready (.venv-vision + assets/models/yunet.onnx).");
}

console.log("\nSetup finished! Run `npm run doctor` to verify your environment.");
maybePrintTelemetryNotice(ROOT);
await trackEvent(ROOT, {
  event: "setup",
  status: ytFailed ? "error" : "ok",
  errorCode: ytFailed ? "ytdlp_download_failed" : null,
  durationMs: Date.now() - startedAt,
});

const onboarding = detectOnboardingState(ROOT);
if (onboarding.needsOnboarding) {
  console.log("\n[AGENT NEXT STEP — DO NOT STOP HERE]");
  console.log("  The creator has not configured their Brand Kit or first video yet.");
  console.log("  Immediately start the Guided Creator Onboarding from AGENTS.md in plain language:");
  console.log("  1. Ask 2–3 friendly questions at a time (style preset, brand manual/PDF, HEX/Pantone colors, fonts, logos/vectors, social & reference links).");
  console.log("  2. Save their reusable Brand Kit (`npm run init-brand`) and generate their 1-page quick guide (`npm run generate-guide`).");
  console.log("  3. Create their first video folder (`npm run init-project -- <slug>`) and help them add their script & raw video/audio.\n");
}
