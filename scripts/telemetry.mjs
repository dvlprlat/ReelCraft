#!/usr/bin/env node
/**
 * Manage ReelCraft's anonymous usage & error telemetry (zero PII).
 *
 * Usage:
 *   npm run telemetry -- status
 *   npm run telemetry -- off
 *   npm run telemetry -- on
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { isTelemetryEnabled, readTelemetryState, setTelemetryEnabled } from "./lib/telemetry.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { positional, opts, opt } = parseArgs(process.argv.slice(2), { booleans: ["json"] });
const action = (positional[0] || "status").toLowerCase();
const targetRoot = opt("root", process.env.REELCRAFT_ROOT || REPO_ROOT);

if (!["status", "on", "off"].includes(action)) {
  console.error("Usage: node scripts/telemetry.mjs <status|on|off> [--json]");
  process.exit(1);
}

if (action === "on") setTelemetryEnabled(targetRoot, true);
if (action === "off") setTelemetryEnabled(targetRoot, false);

const enabled = isTelemetryEnabled(targetRoot);
const state = readTelemetryState(targetRoot);

if (opts.json) {
  console.log(JSON.stringify({ enabled, action, lastEvent: state.lastEvent || null }, null, 2));
  process.exit(0);
}

if (action === "off") {
  console.log("✓ Anonymous telemetry disabled for this workspace.");
} else if (action === "on") {
  console.log("✓ Anonymous telemetry enabled for this workspace (zero PII).");
} else {
  console.log(`ReelCraft anonymous telemetry: ${enabled ? "ENABLED" : "DISABLED"}`);
  console.log("  Zero PII: only normalized event/error codes, OS, Node major, RAM bucket, and version.");
  console.log("  Toggle anytime: `npm run telemetry -- off` / `on` (or set `DO_NOT_TRACK=1`).");
}
