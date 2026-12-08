import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { cleanMatchingFiles, computeTileGrid } from "./cli.mjs";

/**
 * Standard ReelCraft voice cleanup & -14 LUFS loudness normalization filter chain.
 */
export const VOICE_CLEAN_FILTER =
  "highpass=f=80,acompressor=threshold=-18dB:ratio=2.5:attack=15:release=150,loudnorm=I=-14:TP=-1.5:LRA=11";

/**
 * Execute a subprocess synchronously; print stderr and exit on non-zero status.
 */
export function runOrExit(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", ...opts });
  if (r.status !== 0) {
    if (r.stderr) console.error(r.stderr);
    else if (r.error) console.error(r.error.message);
    process.exit(r.status || 1);
  }
  return r;
}

/**
 * Return media duration in seconds using ffprobe.
 */
export function probeDuration(mediaPath) {
  const r = runOrExit("ffprobe", [
    "-v",
    "quiet",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    mediaPath,
  ]);
  return parseFloat(r.stdout.trim()) || 0;
}

/**
 * Return parsed ffprobe metadata with video/audio streams and duration.
 */
export function probeMedia(mediaPath) {
  const r = runOrExit("ffprobe", [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    mediaPath,
  ]);
  const probe = JSON.parse(r.stdout);
  const videoStream = (probe.streams || []).find((s) => s.codec_type === "video") || null;
  const audioStream = (probe.streams || []).find((s) => s.codec_type === "audio") || null;
  const duration = Number(probe.format?.duration || 0);
  return { probe, videoStream, audioStream, duration };
}

/**
 * Export <= 40s MP3 chunks for ReelCraft's mandatory ear-listening gate.
 * Clears stale `ear_check_part*.mp3` files in `outDir` before exporting.
 */
export function exportEarCheckChunks(
  inputPath,
  outDir,
  durationSec,
  { chunkSec = 40, stripVideo = false } = {}
) {
  cleanMatchingFiles(outDir, /^ear_check_part\d+\.mp3$/);
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;

  const chunkCount = Math.ceil(durationSec / chunkSec);
  for (let i = 0; i < chunkCount; i++) {
    const args = ["-nostdin", "-y", "-ss", String(i * chunkSec), "-t", String(chunkSec), "-i", inputPath];
    if (stripVideo) args.push("-vn");
    args.push("-c:a", "libmp3lame", "-b:a", "128k", path.join(outDir, `ear_check_part${i + 1}.mp3`));
    runOrExit("ffmpeg", args);
  }
  return chunkCount;
}

/**
 * Extract 1fps frames into `<outDir>/frames` and build a tiled contact sheet image.
 * Clears stale `f_*.jpg` frames before extracting so shorter re-runs never leak old frames.
 */
export function buildContactSheet(
  videoPath,
  outDir,
  sheetFilename,
  { fps = 1, width = 320, maxCols = 10, padding = 3 } = {}
) {
  const framesDir = path.join(outDir, "frames");
  mkdirSync(framesDir, { recursive: true });
  cleanMatchingFiles(framesDir, /^f_\d+\.jpg$/);

  runOrExit("ffmpeg", [
    "-nostdin",
    "-y",
    "-i",
    videoPath,
    "-vf",
    `fps=${fps},scale=${width}:-1`,
    path.join(framesDir, "f_%03d.jpg"),
  ]);

  const frameCount = readdirSync(framesDir).filter((f) => /^f_\d+\.jpg$/.test(f)).length;
  const { cols, rows } = computeTileGrid(frameCount, maxCols);
  const sheet = path.join(outDir, sheetFilename);

  if (frameCount > 0) {
    runOrExit("ffmpeg", [
      "-nostdin",
      "-y",
      "-pattern_type",
      "glob",
      "-i",
      path.join(framesDir, "f_*.jpg"),
      "-vf",
      `tile=${cols}x${rows}:padding=${padding}:margin=${padding}`,
      "-update",
      "1",
      "-frames:v",
      "1",
      sheet,
    ]);
  }

  return { sheet, frameCount, cols, rows };
}

export const SUPPORTED_LUT_EXTENSIONS = new Set([".cube", ".3dl"]);

/**
 * Validate an optional 3D LUT file path (.cube or .3dl) before invoking FFmpeg.
 */
export function validateLutFile(lutPath) {
  if (!lutPath || typeof lutPath !== "string") {
    return { ok: false, error: "LUT path must be a non-empty string." };
  }
  const resolvedPath = path.resolve(lutPath);
  const ext = path.extname(resolvedPath).toLowerCase();
  if (!SUPPORTED_LUT_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Unsupported LUT format "${ext || "(none)"}" for ${lutPath} (expected .cube or .3dl).`,
    };
  }
  if (!existsSync(resolvedPath)) {
    return { ok: false, error: `LUT file not found: ${lutPath}` };
  }
  return { ok: true, resolvedPath };
}

/**
 * Escape a file path for safe embedding inside FFmpeg filtergraph single-quoted options
 * (e.g. lut3d=file='<escaped>'). Normalizes backslashes to forward slashes for cross-platform safety.
 */
export function escapeFfmpegFilterPath(filePath) {
  return String(filePath)
    .replace(/\\/g, "/")
    .replace(/:/g, "\\:")
    .replace(/'/g, "'\\''");
}
