#!/usr/bin/env node
/**
 * Audio cleanup & loudness normalization for Faceless voiceovers (and raw audio inspection).
 * Normalizes to -14 LUFS / -1.5 dBTP, trims long silences, and exports <= 40s MP3 ear-check chunks.
 *
 * Usage:
 *   node scripts/clean-audio.mjs <input-audio> --out=<dir> [--max-silence=0.45] [--kept-pause=0.16]
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { exportEarCheckChunks, probeDuration, runOrExit, VOICE_CLEAN_FILTER } from "./lib/media.mjs";
import { trackEvent } from "./lib/telemetry.mjs";

const ROOT = process.env.REELCRAFT_ROOT
  ? path.resolve(process.env.REELCRAFT_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const startedAt = Date.now();

const { positional, opt } = parseArgs(process.argv.slice(2));
const input = positional[0];

if (!input) {
  console.error("Usage: node scripts/clean-audio.mjs <input-audio> --out=<dir> [--max-silence=0.45] [--kept-pause=0.16]");
  process.exit(1);
}
if (!existsSync(input)) {
  console.error(`Input audio not found: ${input}`);
  process.exit(1);
}

const outDir = opt("out", path.dirname(input));
const maxSilence = Number(opt("max-silence", "0.45"));
const keptPause = Number(opt("kept-pause", "0.16"));

if (!Number.isFinite(maxSilence) || maxSilence <= 0) {
  console.error(`Invalid --max-silence value: "${opt("max-silence", "")}" (must be a positive number).`);
  process.exit(1);
}
if (!Number.isFinite(keptPause) || keptPause < 0) {
  console.error(`Invalid --kept-pause value: "${opt("kept-pause", "")}" (must be a number >= 0).`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

const normWav = path.join(outDir, "voice.norm.wav");
const cleanWav = path.join(outDir, "voice.clean.wav");

// 1. Clean & normalize voice to -14 LUFS
runOrExit("ffmpeg", [
  "-nostdin", "-y", "-i", input, "-vn",
  "-af", VOICE_CLEAN_FILTER,
  "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le",
  normWav,
]);

// 2. Detect true silences at -42 dB and trim long pauses safely
const dur = probeDuration(normWav);
const silLog = runOrExit("ffmpeg", ["-nostdin", "-i", normWav, "-af", `silencedetect=noise=-42dB:d=${maxSilence}`, "-f", "null", "-"]).stderr;
const starts = [...silLog.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
const ends = [...silLog.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));

// Fail cleanly if the entire file is a single silence from start to end
const isAllSilent = starts.length === 1 && starts[0] <= 0.05 && (ends.length === 0 || ends[0] >= dur - 0.05);
if (isAllSilent) {
  await trackEvent(ROOT, { event: "clean-audio", status: "error", errorCode: "pure_silence", durationMs: Date.now() - startedAt });
  console.error("No speech detected above -42 dB (input audio appears to be completely silent).");
  process.exit(1);
}

const margin = keptPause / 2;
const kept = [];
let cursor = 0;
for (let i = 0; i < starts.length; i++) {
  const s = starts[i];
  const e = ends[i] ?? dur;
  if (s + margin > cursor + 0.05) kept.push([cursor, Math.min(s + margin, dur)]);
  cursor = Math.max(e - margin, 0);
}
if (dur - cursor > 0.05) kept.push([cursor, dur]);

if (kept.length === 0) {
  console.error("No speech detected above -42 dB (no non-silent segments remained after trimming).");
  process.exit(1);
}

const parts = [];
const ins = [];
const splices = [];
let acc = 0;
kept.forEach(([s, e], i) => {
  parts.push(`[0:a]atrim=start=${s.toFixed(3)}:end=${e.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.012,areverse,afade=t=in:st=0:d=0.012,areverse[a${i}]`);
  ins.push(`[a${i}]`);
  acc += e - s;
  if (i < kept.length - 1) splices.push(Number(acc.toFixed(3)));
});
parts.push(`${ins.join("")}concat=n=${kept.length}:v=0:a=1[aout]`);

runOrExit("ffmpeg", ["-nostdin", "-y", "-i", normWav, "-filter_complex", parts.join(";"), "-map", "[aout]", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", cleanWav]);

const cleanDur = probeDuration(cleanWav);
writeFileSync(path.join(outDir, "splices.json"), JSON.stringify(splices, null, 2));

// 3. Export <= 40s MP3 chunks for mandatory direct ear-listening gate
const chunkCount = exportEarCheckChunks(cleanWav, outDir, cleanDur);

console.log(`Clean voice ready: ${cleanWav} (${cleanDur.toFixed(2)}s, ${kept.length} segments, ${splices.length} splices).`);
console.log(`Saved splices.json and ${chunkCount} ear-check MP3 chunk(s) in ${outDir} — run audit-audio.mjs (and listen if supported)!`);
await trackEvent(ROOT, { event: "clean-audio", status: "ok", durationMs: Date.now() - startedAt });
