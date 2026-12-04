#!/usr/bin/env node
/**
 * Generate a short, 1-page personalized quick guide (`GUIA_RAPIDA.md` or `QUICK_GUIDE.md`)
 * tailored to the user's Brand Kit and language.
 *
 * Usage:
 *   npm run generate-guide -- [--lang=es|en] [--root=<dir>] [--json]
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { writeQuickGuide } from "./lib/onboarding.mjs";
import { trackEvent } from "./lib/telemetry.mjs";

const startedAt = Date.now();

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { opts, opt } = parseArgs(process.argv.slice(2), { booleans: ["json"] });
const targetRoot = opt("root", process.env.REELCRAFT_ROOT || REPO_ROOT);

const res = writeQuickGuide(targetRoot, { lang: opt("lang", "") });

await trackEvent(targetRoot, {
  event: "generate-guide",
  status: "ok",
  durationMs: Date.now() - startedAt,
});

if (opts.json) {
  console.log(JSON.stringify(res, null, 2));
  process.exit(0);
}

console.log(`✓ Personalized quick guide written to ${res.outPath}`);
