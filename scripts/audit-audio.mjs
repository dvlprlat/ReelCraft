#!/usr/bin/env node
/**
 * Deterministic acoustic splice auditor for ReelCraft (Spec 004).
 * Inspects every splice timestamp in splices.json against clean.mp4 or voice.clean.wav
 * to flag clipped syllables (CLIPPED_BOUNDARY) and seam transients (SPLICE_CLICK)
 * without requiring native audio input in text-only CLI agents.
 *
 * Usage:
 *   node scripts/audit-audio.mjs <clean.mp4|voice.clean.wav> --splices=<splices.json> [--out=<dir>] [--window-ms=45] [--rms-threshold=-26] [--strict]
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  clampAuditWindow,
  classifySpliceBoundary,
  computePcmStats,
  computeSeamStepDelta,
  DEFAULT_RMS_THRESHOLD_DB,
  DEFAULT_WINDOW_MS,
  pcmBufferToInt16,
  summarizeAudioAudit,
} from "./lib/audio-audit.mjs";
import { parseArgs } from "./lib/cli.mjs";
import { probeDuration } from "./lib/media.mjs";
import { trackEvent } from "./lib/telemetry.mjs";

const ROOT = process.env.REELCRAFT_ROOT
  ? path.resolve(process.env.REELCRAFT_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const startedAt = Date.now();
const SAMPLE_RATE = 48000;

const { positional, opts, opt } = parseArgs(process.argv.slice(2), { booleans: ["strict"] });
const mediaPath = positional[0];
const splicesPath = opt("splices", "");

if (!mediaPath || !splicesPath) {
  console.error(
    "Usage: node scripts/audit-audio.mjs <clean.mp4|voice.clean.wav> --splices=<splices.json> [--out=<dir>] [--window-ms=45] [--rms-threshold=-26] [--strict]"
  );
  process.exit(1);
}
if (!existsSync(mediaPath)) {
  await trackEvent(ROOT, { event: "audit-audio", status: "error", errorCode: "input_not_found", durationMs: Date.now() - startedAt });
  console.error(`Media file not found: ${mediaPath}`);
  process.exit(1);
}
if (!existsSync(splicesPath)) {
  await trackEvent(ROOT, { event: "audit-audio", status: "error", errorCode: "input_not_found", durationMs: Date.now() - startedAt });
  console.error(`Splices file not found: ${splicesPath}`);
  process.exit(1);
}

const windowMs = Number(opt("window-ms", String(DEFAULT_WINDOW_MS)));
const rmsThresholdDb = Number(opt("rms-threshold", String(DEFAULT_RMS_THRESHOLD_DB)));
const strict = Boolean(opts.strict);

if (!Number.isFinite(windowMs) || windowMs <= 0 || windowMs > 500) {
  console.error(`Invalid --window-ms value: "${opt("window-ms", "")}" (must be between 1 and 500).`);
  process.exit(1);
}
if (!Number.isFinite(rmsThresholdDb) || rmsThresholdDb > 0 || rmsThresholdDb < -90) {
  console.error(`Invalid --rms-threshold value: "${opt("rms-threshold", "")}" (must be between -90 and 0).`);
  process.exit(1);
}

let spliceTimestamps;
try {
  spliceTimestamps = JSON.parse(readFileSync(splicesPath, "utf8"));
} catch (err) {
  await trackEvent(ROOT, { event: "audit-audio", status: "error", errorCode: "invalid_segments", durationMs: Date.now() - startedAt });
  console.error(`Invalid JSON in ${splicesPath}: ${err.message}`);
  process.exit(1);
}

if (!Array.isArray(spliceTimestamps) || spliceTimestamps.some((t) => !Number.isFinite(t) || t < 0)) {
  await trackEvent(ROOT, { event: "audit-audio", status: "error", errorCode: "invalid_segments", durationMs: Date.now() - startedAt });
  console.error(`Splices file must contain a JSON array of non-negative timestamps: ${splicesPath}`);
  process.exit(1);
}

const outDir = opt("out", path.dirname(mediaPath));
mkdirSync(outDir, { recursive: true });

const durationSec = probeDuration(mediaPath);
const windowSec = windowMs / 1000;
const results = [];

for (let i = 0; i < spliceTimestamps.length; i++) {
  const ts = spliceTimestamps[i];
  const win = clampAuditWindow(ts, durationSec, windowSec);

  const r = spawnSync(
    "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-ss",
      win.startSec.toFixed(4),
      "-t",
      win.durationSec.toFixed(4),
      "-i",
      mediaPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      String(SAMPLE_RATE),
      "-f",
      "s16le",
      "pipe:1",
    ],
    { maxBuffer: 4 * 1024 * 1024 }
  );

  if (r.status !== 0) {
    const errMsg = r.stderr ? r.stderr.toString("utf8") : r.error?.message || "ffmpeg failed";
    await trackEvent(ROOT, { event: "audit-audio", status: "error", errorCode: "command_failed", durationMs: Date.now() - startedAt });
    console.error(`Failed to extract audio window at splice #${i} (${ts}s): ${errMsg}`);
    process.exit(1);
  }

  const allSamples = pcmBufferToInt16(r.stdout);
  const splitIdx = Math.min(allSamples.length, Math.max(0, Math.round(win.splitOffsetSec * SAMPLE_RATE)));
  const preSamples = allSamples.subarray(0, splitIdx);
  const postSamples = allSamples.subarray(splitIdx);

  const preStats = computePcmStats(preSamples);
  const postStats = computePcmStats(postSamples);
  const boundaryPeakDb = Math.max(preStats.peakDb, postStats.peakDb);
  const maxStepDelta = computeSeamStepDelta(preSamples, postSamples);

  results.push(
    classifySpliceBoundary(
      {
        index: i,
        timestampSec: ts,
        preRmsDb: preStats.rmsDb,
        postRmsDb: postStats.rmsDb,
        boundaryPeakDb,
        maxStepDelta,
      },
      { rmsThresholdDb }
    )
  );
}

const earCheckChunks = readdirSync(outDir)
  .filter((f) => /^ear_check_part\d+\.mp3$/.test(f))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const report = summarizeAudioAudit({
  media: path.basename(mediaPath),
  durationSec,
  splices: results,
  thresholds: { windowMs, rmsThresholdDb },
  earCheckChunks,
});

const auditPath = path.join(outDir, "audio_audit.json");
writeFileSync(auditPath, JSON.stringify(report, null, 2) + "\n");

console.log(
  `Audio splice audit (${report.status.toUpperCase()}): ${report.spliceCount} splice(s), ${report.flaggedCount} flagged -> ${auditPath}`
);
for (const s of report.splices) {
  if (s.flags.length === 0) continue;
  const codes = s.flags.map((f) => `${f.code}(${f.side})`).join(", ");
  console.log(
    `  [splice #${s.index} @ ${s.timestampSec.toFixed(3)}s] ${codes} | pre=${s.preRmsDb} dB, post=${s.postRmsDb} dB, peak=${s.boundaryPeakDb} dB`
  );
}

await trackEvent(ROOT, {
  event: "audit-audio",
  status: report.status === "fail" ? "error" : "ok",
  errorCode: report.status === "fail" ? "clipped_audio" : null,
  durationMs: Date.now() - startedAt,
});

if (strict && report.status === "fail") {
  process.exit(1);
}
