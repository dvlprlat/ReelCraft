#!/usr/bin/env node
/**
 * ReelCraft Updater — safely fast-forwards the git repository and syncs all
 * affected dependencies (npm packages, HyperFrames browser, managed yt-dlp, .venv-vision).
 *
 * Usage:
 *   npm run update
 *   npm run update -- --check          (check only, do not modify anything)
 *   npm run update -- --all            (force-sync all dependencies even if already up to date)
 *   npm run update -- --stash          (auto-stash dirty working tree before pulling)
 *   npm run update -- --skip-ytdlp     (skip yt-dlp download/update)
 *   npm run update -- --json           (machine-readable JSON summary for AI agents)
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { trackEvent } from "./lib/telemetry.mjs";
import { checkForUpdates, classifyChangedFiles, clearUpdateCache, readHyperframesSpec } from "./lib/update.mjs";
import { ensureYtDlp } from "./lib/ytdlp.mjs";

const startedAt = Date.now();

const ROOT = process.env.REELCRAFT_ROOT
  ? path.resolve(process.env.REELCRAFT_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const { opts } = parseArgs(process.argv.slice(2), {
  booleans: ["check", "all", "stash", "skip-ytdlp", "json"],
});

const jsonMode = Boolean(opts.json);
const log = (...m) => {
  if (!jsonMode) console.log(...m);
};

function runCmd(cmd, args, { inherit = !jsonMode } = {}) {
  return spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: inherit ? "inherit" : "pipe",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
}

function gitPipe(args) {
  return spawnSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
}

if (opts.check) {
  const status = checkForUpdates(ROOT, { force: true });
  await trackEvent(ROOT, { event: "update", status: "ok", durationMs: Date.now() - startedAt });

if (jsonMode) {
    console.log(JSON.stringify(status, null, 2));
  } else if (status.status === "update-available") {
    console.log(`⚠ Update available on origin/${status.branch}. Run \`npm run update\`.`);
  } else if (status.status === "up-to-date") {
    console.log(`✓ Already up to date (${status.branch} @ ${status.localSha?.slice(0, 7)}).`);
  } else {
    console.log(`ℹ ${status.status}: ${status.message || ""}`);
  }
  process.exit(0);
}

// 1. Verify git repository
const inside = gitPipe(["rev-parse", "--is-inside-work-tree"]);
if (inside.status !== 0 || inside.stdout.trim() !== "true") {
  const err = { ok: false, error: "Not a git repository. Clone ReelCraft via git to use `npm run update`." };
  if (jsonMode) console.log(JSON.stringify(err, null, 2));
  else console.error(err.error);
  process.exit(1);
}

// 2. Check working tree cleanliness (ignore .cache/ so older clones upgrading into .cache/ aren't blocked)
const dirtyLines = gitPipe(["status", "--porcelain"])
  .stdout.split(/\r?\n/)
  .map((l) => l.trimEnd())
  .filter((l) => l.length > 0 && !/^\?\?\s+\.cache(\/|$)/.test(l));
const dirty = dirtyLines.join("\n");
let stashed = false;
if (dirty) {
  if (!opts.stash) {
    const err = {
      ok: false,
      error: "Working tree has uncommitted changes. Commit/stash them first or re-run with `--stash`.",
      dirtyFiles: dirty.split(/\r?\n/),
    };
    if (jsonMode) console.log(JSON.stringify(err, null, 2));
    else {
      console.error("✗ Working tree has uncommitted changes; aborting update to protect your work.");
      console.error("  Commit or stash your changes, or re-run with: npm run update -- --stash");
    }
    await trackEvent(ROOT, { event: "update", status: "error", errorCode: "dirty_git_tree", durationMs: Date.now() - startedAt });
    process.exit(1);
  }
  log("Stashing uncommitted changes...");
  const st = gitPipe(["stash", "push", "-u", "-m", "reelcraft-auto-update"]);
  if (st.status !== 0) {
    const err = { ok: false, error: `git stash failed: ${st.stderr.trim()}` };
    if (jsonMode) console.log(JSON.stringify(err, null, 2));
    else console.error(err.error);
    process.exit(1);
  }
  stashed = true;
}

const oldHead = gitPipe(["rev-parse", "HEAD"]).stdout.trim();
const oldHfSpec = readHyperframesSpec(ROOT);

// 3. Fast-forward pull
log("Pulling latest changes from origin (git pull --ff-only)...");
const pullRes = runCmd("git", ["pull", "--ff-only"]);
if (pullRes.status !== 0) {
  if (stashed) gitPipe(["stash", "pop"]);
  const err = {
    ok: false,
    error: "git pull --ff-only failed (diverged branch or offline).",
    stderr: (pullRes.stderr || "").trim(),
  };
  if (jsonMode) console.log(JSON.stringify(err, null, 2));
  else console.error(`✗ ${err.error}`);
  await trackEvent(ROOT, { event: "update", status: "error", errorCode: "git_pull_failed", durationMs: Date.now() - startedAt });
  process.exit(1);
}

const newHead = gitPipe(["rev-parse", "HEAD"]).stdout.trim();
const newHfSpec = readHyperframesSpec(ROOT);
const updatedRepo = oldHead !== newHead;

let changedFiles = [];
if (updatedRepo) {
  const diffRes = gitPipe(["diff", "--name-only", `${oldHead}..${newHead}`]);
  if (diffRes.status === 0 && diffRes.stdout.trim()) {
    changedFiles = diffRes.stdout.trim().split(/\r?\n/);
  }
}

const plan = classifyChangedFiles(changedFiles);
const hyperframesChanged = oldHfSpec !== newHfSpec;
const synced = [];

// 4. Sync dependencies
if (opts.all || plan.needsNpmInstall) {
  log("Syncing Node dependencies (npm install)...");
  const npmRes = runCmd("npm", ["install"]);
  if (npmRes.status !== 0) {
    const err = { ok: false, error: "npm install failed", oldHead, newHead };
    if (jsonMode) console.log(JSON.stringify(err, null, 2));
    else console.error("✗ npm install failed.");
    process.exit(1);
  }
  synced.push("npm");
}

if (opts.all || hyperframesChanged) {
  log("Ensuring HyperFrames browser matches updated version...");
  const brRes = runCmd("npx", ["hyperframes", "browser", "ensure"]);
  if (brRes.status === 0) synced.push("hyperframes-browser");
}

let ytdlpResult = null;
if (!opts["skip-ytdlp"]) {
  ytdlpResult = await ensureYtDlp(ROOT, { update: true, quiet: jsonMode });
  if (ytdlpResult.ok) synced.push(`yt-dlp(${ytdlpResult.version})`);
}

const venvPip =
  process.platform === "win32"
    ? path.join(ROOT, ".venv-vision", "Scripts", "pip.exe")
    : path.join(ROOT, ".venv-vision", "bin", "pip");
if ((opts.all || plan.needsVisionUpdate) && existsSync(venvPip)) {
  log("Updating .venv-vision Python packages...");
  const pipRes = runCmd(venvPip, ["install", "--quiet", "-U", "opencv-python-headless", "numpy"]);
  if (pipRes.status === 0) synced.push("venv-vision");
}

clearUpdateCache(ROOT);

if (stashed) {
  log("Restoring stashed changes...");
  gitPipe(["stash", "pop"]);
}

const summary = {
  ok: true,
  updatedRepo,
  oldHead,
  newHead,
  changedFilesCount: changedFiles.length,
  agentsDocsChanged: plan.agentsDocsChanged,
  synced,
  ytdlp: ytdlpResult ? { ok: ytdlpResult.ok, version: ytdlpResult.version, source: ytdlpResult.source } : null,
};

await trackEvent(ROOT, { event: "update", status: "ok", durationMs: Date.now() - startedAt });

if (jsonMode) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log("");
  if (updatedRepo) {
    console.log(`✓ Updated ReelCraft: ${oldHead.slice(0, 7)} → ${newHead.slice(0, 7)} (${changedFiles.length} file(s) changed).`);
  } else {
    console.log(`✓ ReelCraft git repository was already up to date (${newHead.slice(0, 7)}).`);
  }
  if (synced.length > 0) {
    console.log(`✓ Synced dependencies: ${synced.join(", ")}`);
  }
  if (plan.agentsDocsChanged) {
    console.log("\n⚠ AGENTS.md or .agents/skills/ changed in this update.");
    console.log("  → AI agents MUST re-read AGENTS.md before continuing with video tasks.");
  }
  console.log("");
}
