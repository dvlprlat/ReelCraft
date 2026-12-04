#!/usr/bin/env node
/**
 * Download a style reference video (TikTok, Instagram Reels, YouTube Shorts) via yt-dlp
 * and build a 1fps contact sheet so the agent can visually analyze typography, layout, and pacing.
 *
 * Usage:
 *   node scripts/fetch-reference.mjs <url> --out=<dir>
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { buildContactSheet, runOrExit } from "./lib/media.mjs";
import { ensureYtDlp, resolveYtDlp } from "./lib/ytdlp.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { positional, opts, opt } = parseArgs(process.argv.slice(2), { booleans: ["auto-install"] });
const url = positional[0];

if (!url) {
  console.error("Usage: node scripts/fetch-reference.mjs <reference-url> --out=<dir> [--auto-install]");
  process.exit(1);
}

let yt = resolveYtDlp(ROOT);
if (!yt.ok && opts["auto-install"]) {
  yt = await ensureYtDlp(ROOT);
}
if (!yt.ok) {
  console.error("yt-dlp not found. Run `npm run setup -- --yt-dlp` (or pass `--auto-install`).");
  process.exit(1);
}

const outDir = opt("out", "work/reference");
mkdirSync(outDir, { recursive: true });

const refMp4 = path.join(outDir, "reference.mp4");
console.log(`Downloading reference video from ${url} (via ${yt.source} yt-dlp ${yt.version})...`);
runOrExit(yt.bin, ["-S", "ext:mp4:m4a", "--merge-output-format", "mp4", "-o", refMp4, "--force-overwrites", url]);

console.log("Extracting 1fps frames & building contact sheet...");
const { sheet, frameCount, cols, rows } = buildContactSheet(refMp4, outDir, "reference_contact_sheet.jpg", {
  maxCols: 8,
  padding: 4,
});

console.log(`Reference ready: ${refMp4}`);
console.log(`Contact sheet:   ${sheet} (${frameCount} frames, ${cols}x${rows})`);
