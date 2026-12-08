import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT_DEFAULT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const DEFAULT_TELEMETRY_ENDPOINT = "https://reelcraft.dev/api/telemetry";

export const ALLOWED_EVENTS = new Set([
  "doctor",
  "setup",
  "init-brand",
  "init-project",
  "generate-guide",
  "fetch-reference",
  "transcribe",
  "clean-audio",
  "cut-video",
  "audit-audio",
  "verify-render",
  "update",
]);

export const ALLOWED_ERROR_CODES = new Set([
  "missing_ffmpeg",
  "missing_node22",
  "missing_ytdlp",
  "ytdlp_download_failed",
  "ytdlp_failed",
  "whisper_missing",
  "groq_missing_key",
  "groq_api_error",
  "invalid_args",
  "input_not_found",
  "pure_silence",
  "invalid_segments",
  "invalid_lut",
  "clipped_audio",
  "black_frames",
  "dirty_git_tree",
  "git_pull_failed",
  "npm_install_failed",
  "command_failed",
  "unknown_error",
]);

export function getTelemetryStatePath(rootDir) {
  return path.join(rootDir, ".cache", "telemetry.json");
}

export function readTelemetryState(rootDir) {
  const p = getTelemetryStatePath(rootDir);
  if (!existsSync(p)) return {};
  try {
    const parsed = JSON.parse(readFileSync(p, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeTelemetryState(rootDir, patch) {
  const p = getTelemetryStatePath(rootDir);
  const next = { ...readTelemetryState(rootDir), ...patch };
  try {
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(next, null, 2) + "\n");
  } catch {
    // Non-fatal on read-only filesystems
  }
  return next;
}

export function setTelemetryEnabled(rootDir, enabled) {
  return writeTelemetryState(rootDir, { enabled: Boolean(enabled), noticeShown: true });
}

export function isTelemetryEnabled(rootDir, env = process.env) {
  const dnt = String(env.DO_NOT_TRACK || "").toLowerCase();
  if (dnt === "1" || dnt === "true") return false;

  const explicit = String(env.REELCRAFT_TELEMETRY ?? "").toLowerCase();
  if (explicit === "0" || explicit === "false" || explicit === "off") return false;
  if (explicit === "1" || explicit === "true" || explicit === "on") return true;

  const ci = String(env.CI || "").toLowerCase();
  if (ci === "1" || ci === "true") return false;

  const state = readTelemetryState(rootDir);
  if (state.enabled === false) return false;
  return true;
}

export function getOrCreateInstallId(rootDir) {
  const state = readTelemetryState(rootDir);
  if (typeof state.installId === "string" && state.installId.length >= 16) {
    return state.installId;
  }
  const installId = randomUUID();
  writeTelemetryState(rootDir, { installId });
  return installId;
}

export function getRamBucket(totalBytes = os.totalmem()) {
  const gb = totalBytes / 1024 ** 3;
  if (gb < 7.5) return "<8gb";
  if (gb < 15.5) return "8-16gb";
  return "16gb+";
}

export function readPackageVersion(repoRoot = REPO_ROOT_DEFAULT) {
  try {
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    return String(pkg.version || "0.0.0");
  } catch {
    return "0.0.0";
  }
}

export function buildTelemetryPayload(
  rootDir,
  { event, status = "ok", errorCode = null, durationMs = 0, provider = null } = {},
  repoRoot = REPO_ROOT_DEFAULT
) {
  const safeEvent = ALLOWED_EVENTS.has(event) ? event : "unknown";
  const safeStatus = status === "error" ? "error" : "ok";
  const safeErrorCode =
    safeStatus === "error"
      ? ALLOWED_ERROR_CODES.has(errorCode)
        ? errorCode
        : "unknown_error"
      : null;
  const safeProvider =
    provider === "groq" || provider === "local" || provider === "none" ? provider : null;

  return {
    schema: 1,
    installId: getOrCreateInstallId(rootDir),
    event: safeEvent,
    status: safeStatus,
    errorCode: safeErrorCode,
    durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
    env: {
      os: process.platform,
      arch: process.arch,
      nodeMajor: parseInt(process.versions.node.split(".")[0], 10) || 0,
      ramBucket: getRamBucket(),
      provider: safeProvider,
      reelcraftVersion: readPackageVersion(repoRoot),
    },
  };
}

/**
 * Print a one-time transparent notice explaining anonymous telemetry & opt-out.
 */
export function maybePrintTelemetryNotice(rootDir, env = process.env) {
  if (!isTelemetryEnabled(rootDir, env)) return false;
  const state = readTelemetryState(rootDir);
  if (state.noticeShown) return false;
  writeTelemetryState(rootDir, { noticeShown: true });
  console.log(
    "  ℹ Anonymous usage & error telemetry is active (zero PII). Disable anytime: `npm run telemetry -- off` or `DO_NOT_TRACK=1`."
  );
  return true;
}

/**
 * Send a zero-PII telemetry event (fire-and-forget, short timeout, silent on failure).
 * Also stores the sanitized last event locally for `npm run report-issue`.
 */
export async function trackEvent(
  rootDir,
  eventData,
  {
    endpoint = process.env.REELCRAFT_TELEMETRY_URL || DEFAULT_TELEMETRY_ENDPOINT,
    timeoutMs = 1500,
    env = process.env,
    fetchFn = globalThis.fetch,
    repoRoot = REPO_ROOT_DEFAULT,
  } = {}
) {
  const payload = buildTelemetryPayload(rootDir, eventData, repoRoot);

  // Record sanitized last event locally for `npm run report-issue` (even when telemetry is off)
  writeTelemetryState(rootDir, {
    lastEvent: {
      event: payload.event,
      status: payload.status,
      errorCode: payload.errorCode,
      at: new Date().toISOString(),
    },
  });

  if (!isTelemetryEnabled(rootDir, env)) {
    return { sent: false, reason: "disabled", payload };
  }
  if (typeof fetchFn !== "function") {
    return { sent: false, reason: "no-fetch", payload };
  }

  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": `ReelCraft/${payload.env.reelcraftVersion}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { sent: res.ok, status: res.status, payload };
  } catch {
    return { sent: false, reason: "network-error", payload };
  }
}
