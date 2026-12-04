#!/usr/bin/env node
/**
 * Post-render verification gate for ReelCraft.
 * Checks ffprobe streams/duration, blackdetect (0 black frames), ebur128 loudness (-14 LUFS),
 * and builds a 1fps audit contact sheet + ear-check MP3 chunk(s).
 *
 * Usage:
 *   node scripts/verify-render.mjs <out/video.mp4> [--out=<audit-dir>]
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { buildContactSheet, exportEarCheckChunks, probeMedia, runOrExit } from "./lib/media.mjs";
import { trackEvent } from "./lib/telemetry.mjs";

const ROOT = process.env.REELCRAFT_ROOT
  ? path.resolve(process.env.REELCRAFT_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const startedAt = Date.now();

const { positional, opt } = parseArgs(process.argv.slice(2));
const video = positional[0];

if (!video) {
  console.error("Usage: node scripts/verify-render.mjs <out/video.mp4> [--out=<audit-dir>]");
  process.exit(1);
}
if (!existsSync(video)) {
  console.error(`Video file not found: ${video}`);
  process.exit(1);
}

const auditDir = opt("out", path.join(path.dirname(video), "audit"));
mkdirSync(auditDir, { recursive: true });

const { videoStream: vStream, audioStream: aStream, duration } = probeMedia(video);

const checkArgs = ["-nostdin", "-i", video, "-vf", "blackdetect=d=0.1:pix_th=0.10"];
if (aStream) checkArgs.push("-af", "ebur128=peak=true");
checkArgs.push("-f", "null", "-");

const checkRes = runOrExit("ffmpeg", checkArgs);
const blackLines = checkRes.stderr.split("\n").filter((l) => l.includes("black_start"));
const lufsMatch = checkRes.stderr.match(/Integrated loudness:\s*\n\s*I:\s*([-\d.]+)\s*LUFS/);
const peakMatch = checkRes.stderr.match(/True peak:\s*\n\s*Peak:\s*([-\d.]+)\s*dBFS/);

const lufs = lufsMatch ? Number(lufsMatch[1]) : null;
const peak = peakMatch ? Number(peakMatch[1]) : null;

const { sheet, frameCount, cols, rows } = buildContactSheet(video, auditDir, "audit_contact_sheet.jpg", {
  maxCols: 10,
  padding: 3,
});

const earChunks = aStream ? exportEarCheckChunks(video, auditDir, duration, { stripVideo: true }) : 0;

const loudnessWarn = lufs !== null && (lufs < -16 || lufs > -12);
const peakWarn = peak !== null && peak > -1.0;

console.log("\n=== ReelCraft Render Verification ===");
console.log(`  File:         ${video}`);
console.log(`  Video:        ${vStream?.codec_name} ${vStream?.width}x${vStream?.height} (${duration.toFixed(2)}s)`);
console.log(`  Audio:        ${aStream ? `${aStream.codec_name} ${aStream.sample_rate} Hz (${aStream.channels} ch)` : "none"}`);
console.log(`  Black frames: ${blackLines.length === 0 ? "0 ✓" : `${blackLines.length} ✗`}`);
console.log(`  Loudness:     ${lufs !== null ? `${lufs} LUFS${loudnessWarn ? " ⚠ (target -14 LUFS)" : " ✓"}` : "n/a"} | True Peak: ${peak !== null ? `${peak} dBFS${peakWarn ? " ⚠ (target <= -1.0)" : " ✓"}` : "n/a"}`);
console.log(`  Audit sheet:  ${frameCount > 0 ? `${sheet} (${frameCount} frames, ${cols}x${rows})` : "none"}`);
console.log(`  Ear-check:    ${earChunks > 0 ? `${earChunks} MP3 chunk(s) in ${auditDir}` : "none"}\n`);

await trackEvent(ROOT, {
  event: "verify-render",
  status: blackLines.length > 0 ? "error" : "ok",
  errorCode: blackLines.length > 0 ? "black_frames" : null,
  durationMs: Date.now() - startedAt,
});

if (blackLines.length > 0) process.exit(2);
