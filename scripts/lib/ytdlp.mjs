import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

const RELEASES_BASE = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";

/**
 * Return the official standalone yt-dlp release asset name for the given platform & arch.
 */
export function getYtDlpAssetName(platform = process.platform, arch = process.arch) {
  if (platform === "win32") return "yt-dlp.exe";
  if (platform === "darwin") return "yt-dlp_macos";
  if (platform === "linux") {
    if (arch === "arm64") return "yt-dlp_linux_aarch64";
    if (arch === "x64") return "yt-dlp_linux";
  }
  return "yt-dlp";
}

/**
 * Return the repo-managed binary path inside `.tools/`.
 */
export function getManagedYtDlpPath(rootDir, platform = process.platform) {
  return path.join(rootDir, ".tools", platform === "win32" ? "yt-dlp.exe" : "yt-dlp");
}

/**
 * Return the optional `.venv-vision` yt-dlp binary path.
 */
export function getVenvYtDlpPath(rootDir, platform = process.platform) {
  return platform === "win32"
    ? path.join(rootDir, ".venv-vision", "Scripts", "yt-dlp.exe")
    : path.join(rootDir, ".venv-vision", "bin", "yt-dlp");
}

/**
 * Run `<bin> --version` and return `{ ok, version }`.
 */
export function probeYtDlp(bin) {
  try {
    const r = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 8000 });
    if (r.status === 0) {
      const version = (r.stdout || r.stderr || "").trim().split(/\r?\n/)[0] || "unknown";
      return { ok: true, version };
    }
  } catch {
    // ignore spawn errors
  }
  return { ok: false, version: null };
}

/**
 * Resolve yt-dlp in priority order:
 *   1. Repo-managed `.tools/yt-dlp`
 *   2. Repo `.venv-vision/bin/yt-dlp`
 *   3. System `PATH` (`yt-dlp`)
 */
export function resolveYtDlp(
  rootDir,
  { platform = process.platform, checkPath = true, probe = probeYtDlp } = {}
) {
  const candidates = [
    { bin: getManagedYtDlpPath(rootDir, platform), source: "managed", requireFile: true },
    { bin: getVenvYtDlpPath(rootDir, platform), source: "venv", requireFile: true },
  ];
  if (checkPath) {
    candidates.push({ bin: "yt-dlp", source: "system", requireFile: false });
  }

  for (const c of candidates) {
    if (c.requireFile && !existsSync(c.bin)) continue;
    const res = probe(c.bin);
    if (res.ok) {
      return { ok: true, bin: c.bin, source: c.source, version: res.version };
    }
  }

  return { ok: false, bin: null, source: null, version: null };
}

/**
 * Download or update the repo-managed standalone yt-dlp binary into `.tools/yt-dlp`.
 * Falls back to `.venv-vision/bin/pip install -U yt-dlp` if direct download fails.
 */
export async function ensureYtDlp(rootDir, { update = false, quiet = false } = {}) {
  const target = getManagedYtDlpPath(rootDir);
  const toolsDir = path.dirname(target);

  if (existsSync(target)) {
    if (!update) {
      const check = probeYtDlp(target);
      if (check.ok) {
        return { ok: true, bin: target, source: "managed", version: check.version, action: "existing" };
      }
    } else {
      if (!quiet) console.log("Updating repo-managed yt-dlp...");
      const selfUp = spawnSync(target, ["-U"], { encoding: "utf8", timeout: 60_000 });
      if (selfUp.status === 0) {
        const check = probeYtDlp(target);
        if (check.ok) {
          return { ok: true, bin: target, source: "managed", version: check.version, action: "updated" };
        }
      }
    }
  }

  const asset = getYtDlpAssetName();
  const url = `${RELEASES_BASE}/${asset}`;
  const tmpPath = `${target}.tmp`;

  try {
    if (!quiet) console.log(`Downloading ${asset} from yt-dlp releases...`);
    const resp = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(60_000),
      headers: { "User-Agent": "ReelCraft-Setup" },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    mkdirSync(toolsDir, { recursive: true });
    writeFileSync(tmpPath, buf);
    if (process.platform !== "win32") {
      chmodSync(tmpPath, 0o755);
    }
    renameSync(tmpPath, target);

    const check = probeYtDlp(target);
    if (check.ok) {
      return {
        ok: true,
        bin: target,
        source: "managed",
        version: check.version,
        action: update ? "updated" : "installed",
      };
    }
    throw new Error("Downloaded binary failed `--version` verification");
  } catch (err) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }

    // Fallback to .venv-vision pip if available
    const pipBin =
      process.platform === "win32"
        ? path.join(rootDir, ".venv-vision", "Scripts", "pip.exe")
        : path.join(rootDir, ".venv-vision", "bin", "pip");
    if (existsSync(pipBin)) {
      if (!quiet) console.log("Direct download failed; falling back to .venv-vision pip install yt-dlp...");
      const r = spawnSync(pipBin, ["install", "--quiet", "-U", "yt-dlp"], { encoding: "utf8", timeout: 120_000 });
      if (r.status === 0) {
        const venvBin = getVenvYtDlpPath(rootDir);
        const check = probeYtDlp(venvBin);
        if (check.ok) {
          return { ok: true, bin: venvBin, source: "venv", version: check.version, action: "pip-fallback" };
        }
      }
    }

    return { ok: false, bin: null, source: null, version: null, error: String(err?.message || err) };
  }
}
