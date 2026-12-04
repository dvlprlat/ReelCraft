#!/usr/bin/env node
/**
 * ReelCraft Doctor — checks local hardware & tool readiness and recommends
 * Local Mode vs Free Cloud Fallback (Groq Whisper API / Google Colab / Codespaces).
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./lib/cli.mjs";
import { detectOnboardingState } from "./lib/onboarding.mjs";
import { maybePrintTelemetryNotice, trackEvent } from "./lib/telemetry.mjs";
import { checkForUpdates } from "./lib/update.mjs";
import { resolveYtDlp } from "./lib/ytdlp.mjs";

const startedAt = Date.now();

const ROOT = process.env.REELCRAFT_ROOT
  ? path.resolve(process.env.REELCRAFT_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadEnv(ROOT);

function cmdOk(cmd, args = ["--version"]) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 5000 });
  return { ok: r.status === 0, out: (r.stdout || r.stderr || "").trim().split("\n")[0] };
}

const totalRamGb = +(os.totalmem() / 1024 ** 3).toFixed(1);
const cpuCores = os.cpus().length;
const nodeMajor = parseInt(process.versions.node.split(".")[0], 10);

const ffmpeg = cmdOk("ffmpeg", ["-version"]);
const ffprobe = cmdOk("ffprobe", ["-version"]);
const ytdlp = resolveYtDlp(ROOT);
const localHfBin = path.join(ROOT, "node_modules", ".bin", process.platform === "win32" ? "hyperframes.cmd" : "hyperframes");
const hf = existsSync(localHfBin)
  ? cmdOk(localHfBin, ["--version"])
  : { ok: false, out: "run npm install" };
const updateInfo = checkForUpdates(ROOT);
const onboarding = detectOnboardingState(ROOT);

const venvPy = path.join(ROOT, ".venv-vision/bin/python");
const cv2Check = existsSync(venvPy)
  ? cmdOk(venvPy, ["-c", "import cv2; print('OpenCV ' + cv2.__version__)"])
  : { ok: false, out: "not installed (.venv-vision missing)" };

const yunetExists = existsSync(path.join(ROOT, "assets/models/yunet.onnx"));
const whisperBin = existsSync(path.join(ROOT, "whisper.cpp/main")) || existsSync(path.join(ROOT, "whisper.cpp/build/bin/whisper-cli"));
const hasGroqKey = Boolean(process.env.GROQ_API_KEY);
const hasBrowserEnv = Boolean(
  (process.env.HYPERFRAMES_BROWSER_PATH && existsSync(process.env.HYPERFRAMES_BROWSER_PATH)) ||
  existsSync(path.join(os.homedir(), ".hyperframes/browsers")) ||
  cmdOk("which", ["google-chrome"]).ok ||
  cmdOk("which", ["chromium"]).ok ||
  cmdOk("which", ["chromium-browser"]).ok
);

const checks = [
  { name: "Node.js >= 22", ok: nodeMajor >= 22, detail: `v${process.versions.node}` },
  { name: "RAM >= 8 GB (local Whisper)", ok: totalRamGb >= 7.5, detail: `${totalRamGb} GB (${cpuCores} cores)` },
  { name: "FFmpeg + FFprobe", ok: ffmpeg.ok && ffprobe.ok, detail: ffmpeg.ok ? ffmpeg.out.slice(0, 48) : "missing" },
  { name: "HyperFrames CLI", ok: hf.ok, detail: hf.ok ? hf.out : "run npm install" },
  { name: "yt-dlp (style references)", ok: ytdlp.ok, detail: ytdlp.ok ? `${ytdlp.version} (${ytdlp.source})` : "missing (run `npm run setup -- --yt-dlp`)" },
  {
    name: "ReelCraft updates",
    ok: updateInfo.status !== "update-available",
    detail:
      updateInfo.status === "update-available"
        ? `update available on origin/${updateInfo.branch} — run \`npm run update\``
        : updateInfo.status === "up-to-date"
          ? `up to date (${updateInfo.localSha?.slice(0, 7)})`
          : updateInfo.status === "ahead"
            ? `local branch ahead (${updateInfo.localSha?.slice(0, 7)})`
            : `skipped (${updateInfo.status})`,
  },
  { name: "OpenCV + YuNet (face tracking)", ok: cv2Check.ok && yunetExists, detail: cv2Check.ok ? `${cv2Check.out} + yunet.onnx` : cv2Check.out },
  { name: "Local whisper.cpp", ok: whisperBin, detail: whisperBin ? "installed" : "not installed (or use Groq free tier)" },
  { name: "Groq Free Cloud API (GROQ_API_KEY)", ok: hasGroqKey, detail: hasGroqKey ? "configured" : "not set in .env" },
  {
    name: "Creator Brand Kit (brand/)",
    ok: onboarding.hasBrandProfile,
    detail: onboarding.hasBrandProfile
      ? `configured (${onboarding.projectSlugs.length} project(s) in input/)`
      : "not configured yet (run guided onboarding / `npm run init-brand`)",
  },
];

console.log("\n=== ReelCraft Environment Doctor ===\n");
for (const c of checks) {
  console.log(`  ${c.ok ? "✓" : "✗"} ${c.name.padEnd(36)} ${c.detail}`);
}

console.log("\n=== Recommendation ===");
if (!ffmpeg.ok || nodeMajor < 22) {
  console.log("  ⚠ Missing hard prerequisites (Node 22+ or FFmpeg).");
  console.log("  → Use free cloud option: GitHub Codespaces (.devcontainer/) or Google Colab (cloud/reelcraft_colab.ipynb).");
} else if (totalRamGb < 7.5 || (!whisperBin && !hasGroqKey)) {
  console.log("  → Recommended mode: HYBRID / FREE CLOUD TRANSCRIPTION");
  console.log("    1. Get a free GROQ_API_KEY at https://console.groq.com and add it to .env");
  console.log("    2. Run transcription with: npm run transcribe -- <audio> --provider=groq");
  console.log("    3. Or run the full pipeline on free T4 GPU via cloud/reelcraft_colab.ipynb");
} else {
  console.log("  ✓ Ready for full LOCAL + HYBRID execution!");
  if (updateInfo.status === "update-available") console.log("  ⚠ A newer version of ReelCraft is available — run `npm run update` to pull latest code & dependencies.");
  if (!ytdlp.ok) console.log("  ℹ Install repo-managed yt-dlp for style references: npm run setup -- --yt-dlp");
  if (!cv2Check.ok) console.log("  ℹ Optional for talking-head eye-line tracking: npm run setup -- --vision");
  if (!hasBrowserEnv) console.log("  ℹ Ensure HyperFrames browser: npx hyperframes browser ensure");
}
if (onboarding.needsOnboarding) {
  console.log("\n[AGENT NEXT STEP — GUIDED ONBOARDING]");
  console.log("  Do NOT stop with 'everything is ready'. Guide the creator step-by-step per AGENTS.md:");
  if (!onboarding.hasBrandProfile) {
    console.log("  → Configure reusable Brand Kit (preset, HEX/Pantone, fonts, PDF manual, logos, socials): `npm run init-brand` + `npm run generate-guide`");
  }
  if (!onboarding.hasProjects) {
    console.log("  → Create their first video project folder (`npm run init-project -- <slug>`) and collect script + raw video/audio.");
  }
}
maybePrintTelemetryNotice(ROOT);
await trackEvent(ROOT, {
  event: "doctor",
  status: !ffmpeg.ok || nodeMajor < 22 ? "error" : "ok",
  errorCode: nodeMajor < 22 ? "missing_node22" : !ffmpeg.ok ? "missing_ffmpeg" : null,
  durationMs: Date.now() - startedAt,
  provider: hasGroqKey ? "groq" : whisperBin ? "local" : "none",
});
console.log("");
