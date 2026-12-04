#!/usr/bin/env node
/**
 * Scaffold a new ReelCraft video project folder under `input/<slug>/`.
 *
 * Usage:
 *   npm run init-project -- <slug> [--mode=talking-head|faceless] [--lang=es|en] [--root=<dir>] [--json]
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { initProjectWorkspace } from "./lib/onboarding.mjs";
import { trackEvent } from "./lib/telemetry.mjs";

const startedAt = Date.now();

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { positional, opts, opt } = parseArgs(process.argv.slice(2), { booleans: ["json"] });
const slug = positional[0];

if (!slug) {
  console.error("Usage: node scripts/init-project.mjs <slug> [--mode=talking-head|faceless] [--lang=es|en]");
  process.exit(1);
}

const targetRoot = opt("root", process.env.REELCRAFT_ROOT || REPO_ROOT);
const res = initProjectWorkspace(targetRoot, slug, {
  mode: opt("mode", "talking-head"),
  lang: opt("lang", "es"),
});

await trackEvent(targetRoot, {
  event: "init-project",
  status: "ok",
  durationMs: Date.now() - startedAt,
});

if (opts.json) {
  console.log(JSON.stringify(res, null, 2));
  process.exit(0);
}

console.log(`✓ Project folder ready: ${res.projectDir} (${res.mode})`);
if (res.createdFiles.length > 0) {
  console.log(`  Created: ${res.createdFiles.join(", ")}`);
}
console.log(
  res.mode === "faceless"
    ? `  Drop your voiceover (voice.mp3 / voice.wav) into input/${res.slug}/ and paste your script in script.md.`
    : `  Drop your raw camera video (raw.mp4 / raw.mov) into input/${res.slug}/ and paste your script in script.md.`
);
