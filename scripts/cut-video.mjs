#!/usr/bin/env node
/**
 * Talking-Head video cutter for ReelCraft.
 * Takes a raw video + JSON list of verified [startSec, endSec] speech segments,
 * scales to 1080x1920 30fps (-g 30 for instant HyperFrames seeking), normalizes audio to -14 LUFS,
 * exports splices.json, and exports <= 40s MP3 ear-check chunks.
 *
 * Usage:
 *   node scripts/cut-video.mjs <raw-video> --segments=<segments.json> --out=<dir> [--lut=<file.cube>]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import {
  escapeFfmpegFilterPath,
  exportEarCheckChunks,
  probeDuration,
  runOrExit,
  validateLutFile,
  VOICE_CLEAN_FILTER,
} from "./lib/media.mjs";
import { trackEvent } from "./lib/telemetry.mjs";

const ROOT = process.env.REELCRAFT_ROOT
  ? path.resolve(process.env.REELCRAFT_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const startedAt = Date.now();

const { positional, opt } = parseArgs(process.argv.slice(2));
const input = positional[0];
const segmentsPath = opt("segments", "");
const lutArg = opt("lut", "");

if (!input || !segmentsPath) {
  console.error("Usage: node scripts/cut-video.mjs <raw-video> --segments=<segments.json> --out=<dir> [--lut=<file.cube>]");
  process.exit(1);
}
if (!existsSync(input)) {
  console.error(`Input video not found: ${input}`);
  process.exit(1);
}
if (!existsSync(segmentsPath)) {
  console.error(`Segments file not found: ${segmentsPath}`);
  process.exit(1);
}

let lutFilter = "";
if (lutArg) {
  const lutCheck = validateLutFile(lutArg);
  if (!lutCheck.ok) {
    await trackEvent(ROOT, { event: "cut-video", status: "error", errorCode: "invalid_lut", durationMs: Date.now() - startedAt });
    console.error(lutCheck.error);
    process.exit(1);
  }
  lutFilter = `,lut3d=file='${escapeFfmpegFilterPath(lutCheck.resolvedPath)}':interp=tetrahedral`;
}

let segments;
try {
  segments = JSON.parse(readFileSync(segmentsPath, "utf8"));
} catch (err) {
  console.error(`Invalid JSON in ${segmentsPath}: ${err.message}`);
  process.exit(1);
}

if (!Array.isArray(segments) || segments.length === 0) {
  console.error(`Segments file must contain a non-empty JSON array of [startSec, endSec] pairs: ${segmentsPath}`);
  process.exit(1);
}
for (let i = 0; i < segments.length; i++) {
  const seg = segments[i];
  if (!Array.isArray(seg) || seg.length !== 2 || !Number.isFinite(seg[0]) || !Number.isFinite(seg[1]) || seg[0] < 0 || seg[1] <= seg[0]) {
    console.error(`Invalid segment at index ${i}: ${JSON.stringify(seg)} (expected [start, end] with 0 <= start < end).`);
    process.exit(1);
  }
}

const outDir = opt("out", path.dirname(input));
mkdirSync(outDir, { recursive: true });

const parts = [];
const ins = [];
const splices = [];
let acc = 0;

segments.forEach(([s, e], i) => {
  parts.push(`[0:v]trim=start=${s.toFixed(3)}:end=${e.toFixed(3)},setpts=PTS-STARTPTS${lutFilter},scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p[v${i}]`);
  parts.push(`[0:a]atrim=start=${s.toFixed(3)}:end=${e.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.012,areverse,afade=t=in:st=0:d=0.012,areverse[a${i}]`);
  ins.push(`[v${i}][a${i}]`);
  acc += e - s;
  if (i < segments.length - 1) splices.push(Number(acc.toFixed(3)));
});

parts.push(`${ins.join("")}concat=n=${segments.length}:v=1:a=1[vout][acat]`);
parts.push(`[acat]${VOICE_CLEAN_FILTER}[anorm]`);

const cleanMp4 = path.join(outDir, "clean.mp4");
runOrExit("ffmpeg", [
  "-nostdin", "-y", "-i", input,
  "-filter_complex", parts.join(";"),
  "-map", "[vout]", "-map", "[anorm]",
  "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-g", "30", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
  cleanMp4,
]);

const dur = probeDuration(cleanMp4);
writeFileSync(path.join(outDir, "splices.json"), JSON.stringify(splices, null, 2));

// Export <= 40s MP3 chunks for mandatory direct ear-listening gate
const chunkCount = exportEarCheckChunks(cleanMp4, outDir, dur, { stripVideo: true });

console.log(`Clean talking-head video ready: ${cleanMp4} (${dur.toFixed(2)}s, ${splices.length} splices).`);
console.log(`Saved splices.json and ${chunkCount} ear-check MP3 chunk(s) — LISTEN directly before composing!`);
await trackEvent(ROOT, { event: "cut-video", status: "ok", durationMs: Date.now() - startedAt });
