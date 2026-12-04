#!/usr/bin/env node
/**
 * Generate a 100% sanitized diagnostic summary for reporting issues on GitHub.
 * Never includes file paths, scripts, brand assets, or API keys.
 *
 * Usage:
 *   npm run report-issue
 *   npm run report-issue -- --json
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { detectOnboardingState } from "./lib/onboarding.mjs";
import { getRamBucket, isTelemetryEnabled, readPackageVersion, readTelemetryState } from "./lib/telemetry.mjs";
import { resolveYtDlp } from "./lib/ytdlp.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { opts, opt } = parseArgs(process.argv.slice(2), { booleans: ["json"] });
const targetRoot = opt("root", process.env.REELCRAFT_ROOT || REPO_ROOT);

function cmdOk(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 4000 });
  return r.status === 0;
}

const gitShaRes = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: targetRoot, encoding: "utf8", timeout: 3000 });
const ytdlp = resolveYtDlp(targetRoot);
const onboarding = detectOnboardingState(targetRoot);
const tState = readTelemetryState(targetRoot);

const diag = {
  reelcraftVersion: readPackageVersion(REPO_ROOT),
  gitCommit: gitShaRes.status === 0 ? gitShaRes.stdout.trim() : "non-git",
  os: `${process.platform} (${process.arch})`,
  node: `v${process.versions.node}`,
  ramBucket: getRamBucket(os.totalmem()),
  cpuCores: os.cpus().length,
  tools: {
    ffmpeg: cmdOk("ffmpeg", ["-version"]),
    ffprobe: cmdOk("ffprobe", ["-version"]),
    ytdlp: ytdlp.ok ? `${ytdlp.source} (${ytdlp.version})` : "missing",
    hyperframes: existsSync(path.join(targetRoot, "node_modules", ".bin", process.platform === "win32" ? "hyperframes.cmd" : "hyperframes")),
    opencvVenv: existsSync(path.join(targetRoot, ".venv-vision", "bin", "python")),
    whisperLocal:
      existsSync(path.join(targetRoot, "whisper.cpp", "main")) ||
      existsSync(path.join(targetRoot, "whisper.cpp", "build", "bin", "whisper-cli")),
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
  },
  onboarding: {
    hasBrandKit: onboarding.hasBrandProfile,
    projectCount: onboarding.projectSlugs.length,
  },
  telemetryEnabled: isTelemetryEnabled(targetRoot),
  lastEvent: tState.lastEvent || null,
};

if (opts.json) {
  console.log(JSON.stringify(diag, null, 2));
  process.exit(0);
}

const mdBlock = [
  "### ReelCraft Diagnostic Report (Sanitized — Zero PII)",
  `- **Version:** ${diag.reelcraftVersion} (\`${diag.gitCommit}\`)`,
  `- **System:** ${diag.os} · Node ${diag.node} · RAM ${diag.ramBucket} (${diag.cpuCores} cores)`,
  `- **Tools:** FFmpeg=${diag.tools.ffmpeg ? "ok" : "missing"}, yt-dlp=${diag.tools.ytdlp}, HyperFrames=${diag.tools.hyperframes ? "ok" : "missing"}, OpenCV=${diag.tools.opencvVenv ? "ok" : "missing"}, WhisperLocal=${diag.tools.whisperLocal ? "yes" : "no"}, GroqKey=${diag.tools.groqConfigured ? "set" : "unset"}`,
  `- **Workspace:** BrandKit=${diag.onboarding.hasBrandKit ? "yes" : "no"}, Projects=${diag.onboarding.projectCount}`,
  `- **Last Recorded Event:** ${diag.lastEvent ? `${diag.lastEvent.event} (${diag.lastEvent.status}${diag.lastEvent.errorCode ? `: ${diag.lastEvent.errorCode}` : ""}) @ ${diag.lastEvent.at}` : "none"}`,
].join("\n");

const issueTitle = diag.lastEvent?.errorCode
  ? `Bug: ${diag.lastEvent.event} failed (${diag.lastEvent.errorCode})`
  : "Bug report: ReelCraft issue";
const issueUrl = `https://github.com/dvlprlat/ReelCraft/issues/new?title=${encodeURIComponent(issueTitle)}&body=${encodeURIComponent(mdBlock + "\n\n### What happened?\nDescribe what you were trying to do:\n")}`;

console.log("\n" + mdBlock + "\n");
console.log("Open a pre-filled GitHub Issue:");
console.log(`  ${issueUrl}\n`);
