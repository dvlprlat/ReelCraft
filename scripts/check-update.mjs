#!/usr/bin/env node
/**
 * ReelCraft Update Checker — fast, cached, offline-safe check against origin.
 * Usage:
 *   npm run check-update
 *   npm run check-update -- --force
 *   npm run check-update -- --json
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { checkForUpdates } from "./lib/update.mjs";
import { resolveYtDlp } from "./lib/ytdlp.mjs";

const ROOT = process.env.REELCRAFT_ROOT
  ? path.resolve(process.env.REELCRAFT_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const { opts } = parseArgs(process.argv.slice(2), { booleans: ["force", "json"] });
const info = checkForUpdates(ROOT, { force: Boolean(opts.force) });
const ytdlp = resolveYtDlp(ROOT);

const report = {
  ...info,
  ytdlp: { ok: ytdlp.ok, source: ytdlp.source, version: ytdlp.version },
  updateCommand: "npm run update",
};

if (opts.json) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

if (info.status === "update-available") {
  const behind = info.behindCount != null ? ` (${info.behindCount} commit${info.behindCount === 1 ? "" : "s"} behind)` : "";
  console.log(`\n⚠ ReelCraft update available on origin/${info.branch}${behind}.`);
  console.log(`  Local:  ${info.localSha?.slice(0, 7)}`);
  console.log(`  Remote: ${info.remoteSha?.slice(0, 7)}`);
  console.log("  → Run `npm run update` to pull the latest repo and sync dependencies.\n");
} else if (info.status === "up-to-date") {
  console.log(`✓ ReelCraft is up to date (${info.branch} @ ${info.localSha?.slice(0, 7)}).`);
} else if (info.status === "ahead") {
  console.log(`ℹ ReelCraft local branch (${info.branch}) is ahead of origin.`);
} else {
  console.log(`ℹ Update check skipped: ${info.message}`);
}

if (!ytdlp.ok) {
  console.log("⚠ yt-dlp is not installed yet. Run `npm run setup -- --yt-dlp` (or `npm run update`).");
}
