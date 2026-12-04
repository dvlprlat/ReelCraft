#!/usr/bin/env node
/**
 * Initialize or update ReelCraft's reusable Brand Kit (`brand/profile.json` + asset folders).
 *
 * Usage:
 *   npm run init-brand -- --name="Mi Marca" --preset=editorial-clean --lang=es [options]
 *
 * Options:
 *   --name=<brand> --handle=<@user> --preset=<id> --lang=<es|en>
 *   --accent=<#hex> --bg=<#hex> --text=<#hex> --secondary=<#hex> --pantone="485 C,Cool Gray 11"
 *   --heading-font=<name> --accent-font=<name> --caption-font=<name>
 *   --tone="..." --pacing=<fast|dynamic|balanced|calm> --captions=<word-pop|phrase-highlight|clean-minimal>
 *   --glossary="BrandName,ProductX" --avoid="emojis,glitch" --cta="..." --music-vibe="..."
 *   --platforms="tiktok,instagram-reels,youtube-shorts" --socials="https://..." --references="https://..."
 *   --force  --root=<dir>  --json
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cli.mjs";
import { initBrandWorkspace, loadStylePresets } from "./lib/onboarding.mjs";
import { trackEvent } from "./lib/telemetry.mjs";

const startedAt = Date.now();

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { opts, opt } = parseArgs(process.argv.slice(2), { booleans: ["force", "json", "list-presets"] });

if (opts["list-presets"]) {
  const presets = loadStylePresets(REPO_ROOT);
  if (opts.json) {
    console.log(JSON.stringify(presets, null, 2));
  } else {
    console.log("\nAvailable ReelCraft style presets:\n");
    for (const p of Object.values(presets)) {
      console.log(`  - ${p.id.padEnd(16)} ${p.label.es} / ${p.label.en} (${p.palette.accent})`);
    }
    console.log("");
  }
  process.exit(0);
}

const targetRoot = opt("root", process.env.REELCRAFT_ROOT || REPO_ROOT);
const result = initBrandWorkspace(
  targetRoot,
  {
    name: opt("name", ""),
    handle: opt("handle", ""),
    preset: opt("preset", "editorial-clean"),
    lang: opt("lang", "es"),
    accent: opt("accent", ""),
    background: opt("bg", ""),
    text: opt("text", ""),
    secondaryAccent: opt("secondary", ""),
    pantone: opt("pantone", ""),
    headingFont: opt("heading-font", ""),
    accentFont: opt("accent-font", ""),
    captionFont: opt("caption-font", ""),
    tone: opt("tone", ""),
    pacing: opt("pacing", ""),
    captionStyle: opt("captions", ""),
    glossary: opt("glossary", ""),
    avoid: opt("avoid", ""),
    cta: opt("cta", ""),
    musicVibe: opt("music-vibe", ""),
    platforms: opt("platforms", ""),
    socials: opt("socials", ""),
    references: opt("references", ""),
    force: Boolean(opts.force),
  },
  REPO_ROOT
);

await trackEvent(targetRoot, {
  event: "init-brand",
  status: "ok",
  durationMs: Date.now() - startedAt,
});

if (opts.json) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

if (result.skipped) {
  console.log(`ℹ Brand Kit already exists at ${result.profilePath} (pass --force to overwrite).`);
} else {
  console.log(`✓ Brand Kit ready at ${result.profilePath}`);
  console.log("  Folders created: brand/manual/, brand/logos/, brand/fonts/, brand/music/, brand/media/");
  console.log("  Next: run `npm run generate-guide` to create your 1-page personalized quick guide.");
}
