import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

export const DEFAULT_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export function getUpdateCachePath(rootDir) {
  return path.join(rootDir, ".cache", "update-check.json");
}

export function readUpdateCache(rootDir, { ttlMs = DEFAULT_CACHE_TTL_MS, now = Date.now(), localSha = null, branch = null } = {}) {
  const cachePath = getUpdateCachePath(rootDir);
  if (!existsSync(cachePath)) return null;
  try {
    const data = JSON.parse(readFileSync(cachePath, "utf8"));
    if (!data || typeof data.checkedAt !== "number") return null;
    if (now - data.checkedAt >= ttlMs) return null;
    if (localSha && data.localSha !== localSha) return null;
    if (branch && data.branch !== branch) return null;
    return { ...data, cached: true };
  } catch {
    return null;
  }
}

export function writeUpdateCache(rootDir, payload) {
  const cachePath = getUpdateCachePath(rootDir);
  try {
    mkdirSync(path.dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify(payload, null, 2) + "\n");
  } catch {
    // Non-fatal on read-only filesystems
  }
}

export function clearUpdateCache(rootDir) {
  const cachePath = getUpdateCachePath(rootDir);
  try {
    if (existsSync(cachePath)) unlinkSync(cachePath);
  } catch {
    // ignore
  }
}

function git(rootDir, args, timeoutMs = 5000) {
  return spawnSync("git", args, {
    cwd: rootDir,
    encoding: "utf8",
    timeout: timeoutMs,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
}

/**
 * Lightweight, non-blocking check comparing local HEAD against origin/<branch>.
 * Uses `git ls-remote` with a short timeout so it never mutates local refs or hangs offline.
 */
export function checkForUpdates(
  rootDir,
  { force = false, timeoutMs = 3000, ttlMs = DEFAULT_CACHE_TTL_MS, now = Date.now() } = {}
) {
  const inside = git(rootDir, ["rev-parse", "--is-inside-work-tree"]);
  if (inside.status !== 0 || inside.stdout.trim() !== "true") {
    return {
      status: "non-git",
      branch: null,
      localSha: null,
      remoteSha: null,
      behindCount: null,
      checkedAt: now,
      cached: false,
      message: "Not a git repository",
    };
  }

  const headRes = git(rootDir, ["rev-parse", "HEAD"]);
  const branchRes = git(rootDir, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const localSha = headRes.status === 0 ? headRes.stdout.trim() : null;
  const branch = branchRes.status === 0 ? branchRes.stdout.trim() : "main";
  if (!localSha) {
    return {
      status: "non-git",
      branch,
      localSha: null,
      remoteSha: null,
      behindCount: null,
      checkedAt: now,
      cached: false,
      message: "Repository has no commits yet",
    };
  }

  if (!force) {
    const cached = readUpdateCache(rootDir, { ttlMs, now, localSha, branch });
    if (cached) return cached;
  }

  const refSpec = branch && branch !== "HEAD" ? `refs/heads/${branch}` : "HEAD";
  const remoteRes = git(rootDir, ["ls-remote", "origin", refSpec], timeoutMs);
  if (remoteRes.status !== 0 || !remoteRes.stdout.trim()) {
    return {
      status: "offline",
      branch,
      localSha,
      remoteSha: null,
      behindCount: null,
      checkedAt: now,
      cached: false,
      message: "Could not reach origin (offline or no remote configured)",
    };
  }

  const remoteSha = remoteRes.stdout.trim().split(/\s+/)[0];
  let status = "up-to-date";
  let behindCount = 0;

  if (remoteSha && localSha && remoteSha !== localSha) {
    const isAncestor = git(rootDir, ["merge-base", "--is-ancestor", remoteSha, "HEAD"]);
    if (isAncestor.status === 0) {
      status = "ahead";
      behindCount = 0;
    } else {
      status = "update-available";
      const countRes = git(rootDir, ["rev-list", "--count", `HEAD..${remoteSha}`]);
      behindCount = countRes.status === 0 ? parseInt(countRes.stdout.trim(), 10) : null;
    }
  }

  const result = {
    status,
    branch,
    localSha,
    remoteSha,
    behindCount,
    checkedAt: now,
    cached: false,
  };
  writeUpdateCache(rootDir, result);
  return result;
}

/**
 * Inspect repo-relative changed file paths between OLD_HEAD and NEW_HEAD
 * to determine which dependencies and agent docs need attention.
 */
export function classifyChangedFiles(files) {
  const list = Array.isArray(files) ? files : [];
  const needsNpmInstall = list.some((f) => f === "package.json" || f === "package-lock.json");
  const needsVisionUpdate = list.some((f) => f === "scripts/analyze-cuts.py" || f === "scripts/setup.mjs");
  const agentsDocsChanged = list.some(
    (f) => f === "AGENTS.md" || f === "CLAUDE.md" || f === "opencode.json" || f.startsWith(".agents/skills/")
  );
  return {
    needsNpmInstall,
    needsVisionUpdate,
    agentsDocsChanged,
    changedFiles: list,
  };
}

/**
 * Read package.json hyperframes dependency spec (for detecting browser sync needs).
 */
export function readHyperframesSpec(rootDir) {
  try {
    const pkg = JSON.parse(readFileSync(path.join(rootDir, "package.json"), "utf8"));
    return pkg?.dependencies?.hyperframes || null;
  } catch {
    return null;
  }
}
