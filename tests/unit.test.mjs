import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cleanMatchingFiles, computeTileGrid, loadEnv, parseArgs } from "../scripts/lib/cli.mjs";
import { detectForensicFlags, mergeWhisperTokens, normalizeLang } from "../scripts/transcribe.mjs";
import { classifyChangedFiles, clearUpdateCache, readUpdateCache, writeUpdateCache } from "../scripts/lib/update.mjs";
import { getManagedYtDlpPath, getVenvYtDlpPath, getYtDlpAssetName, resolveYtDlp } from "../scripts/lib/ytdlp.mjs";
import {
  detectOnboardingState,
  initBrandWorkspace,
  initProjectWorkspace,
  loadStylePresets,
  readBrandGlossaryPrompt,
  sanitizeSlug,
  writeQuickGuide,
} from "../scripts/lib/onboarding.mjs";
import {
  buildTelemetryPayload,
  getRamBucket,
  isTelemetryEnabled,
  setTelemetryEnabled,
  trackEvent,
} from "../scripts/lib/telemetry.mjs";
import {
  clampAuditWindow,
  classifySpliceBoundary,
  computePcmStats,
  computeSeamStepDelta,
  SILENCE_FLOOR_DB,
  summarizeAudioAudit,
} from "../scripts/lib/audio-audit.mjs";
import { escapeFfmpegFilterPath, validateLutFile } from "../scripts/lib/media.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("cli.parseArgs: supports --key=value, --key value, booleans, and positional args", () => {
  const res = parseArgs(["input/raw.mp4", "--out", "work/demo", "--lang=es", "--prompt", "Hola mundo"]);
  assert.deepEqual(res.positional, ["input/raw.mp4"]);
  assert.equal(res.opt("out"), "work/demo");
  assert.equal(res.opt("lang"), "es");
  assert.equal(res.opt("prompt"), "Hola mundo");
  assert.equal(res.opt("missing", "fallback"), "fallback");

  const withBool = parseArgs(["--full", "input.mp4"], { booleans: ["full"] });
  assert.equal(withBool.opts.full, true);
  assert.deepEqual(withBool.positional, ["input.mp4"]);
});

test("cli.loadEnv: loads key=value without overriding existing env vars", () => {
  const tmp = path.join(os.tmpdir(), `rc-env-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  writeFileSync(path.join(tmp, ".env"), '# comment\nRC_TEST_A="hello"\nRC_TEST_B=world\n');
  process.env.RC_TEST_B = "preset";
  try {
    loadEnv(tmp);
    assert.equal(process.env.RC_TEST_A, "hello");
    assert.equal(process.env.RC_TEST_B, "preset");
  } finally {
    delete process.env.RC_TEST_A;
    delete process.env.RC_TEST_B;
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("cli.cleanMatchingFiles & computeTileGrid", () => {
  const tmp = path.join(os.tmpdir(), `rc-clean-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  try {
    writeFileSync(path.join(tmp, "f_001.jpg"), "a");
    writeFileSync(path.join(tmp, "f_002.jpg"), "b");
    writeFileSync(path.join(tmp, "keep.txt"), "c");
    const removed = cleanMatchingFiles(tmp, /^f_\d+\.jpg$/);
    assert.equal(removed, 2);
    assert.deepEqual(readdirSync(tmp), ["keep.txt"]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  assert.deepEqual(computeTileGrid(0, 10), { cols: 1, rows: 1 });
  assert.deepEqual(computeTileGrid(5, 10), { cols: 5, rows: 1 });
  assert.deepEqual(computeTileGrid(85, 10), { cols: 10, rows: 9 });
});

test("transcribe helpers: normalizeLang, mergeWhisperTokens, detectForensicFlags", () => {
  assert.equal(normalizeLang("auto"), "");
  assert.equal(normalizeLang("AUTO"), "");
  assert.equal(normalizeLang("  "), "");
  assert.equal(normalizeLang("es"), "es");

  const merged = mergeWhisperTokens([
    {
      tokens: [
        { text: "[_BEG_]", offsets: { from: 0, to: 0 }, p: 1 },
        { text: " Ho", offsets: { from: 100, to: 200 }, p: 0.9 },
        { text: "la", offsets: { from: 200, to: 350 }, p: 0.6 },
        { text: ",", offsets: { from: 350, to: 380 }, p: 0.95 },
        { text: " mundo", offsets: { from: 1800, to: 2200 }, p: 0.92 },
      ],
    },
  ]);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged[0], { text: "Hola,", startMs: 100, endMs: 380, confidence: 0.6 });
  assert.deepEqual(merged[1], { text: "mundo", startMs: 1800, endMs: 2200, confidence: 0.92 });

  const { suspiciousSpans, lowConf } = detectForensicFlags(merged);
  assert.equal(suspiciousSpans.length, 1);
  assert.equal(suspiciousSpans[0].word, "Hola,");
  assert.equal(suspiciousSpans[0].spanSec, 1.7);
  assert.equal(lowConf.length, 1);
  assert.equal(lowConf[0].text, "Hola,");
});

test("repo integrity: package.json scripts, SFX manifest, YuNet model, Colab notebook, Python syntax", () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
  for (const [name, cmd] of Object.entries(pkg.scripts)) {
    const m = cmd.match(/node\s+(scripts\/[^\s]+)/);
    if (m) assert.ok(existsSync(path.join(ROOT, m[1])), `Script ${name} -> ${m[1]} missing`);
  }

  const manifest = JSON.parse(readFileSync(path.join(ROOT, "assets/sfx/manifest.json"), "utf8"));
  const sfxDir = path.join(ROOT, "assets/sfx");
  const actualMp3s = new Set(readdirSync(sfxDir).filter((f) => f.endsWith(".mp3")));
  const manifestMp3s = new Set(Object.values(manifest).map((e) => e.file));
  for (const f of manifestMp3s) assert.ok(actualMp3s.has(f), `Manifest SFX missing on disk: ${f}`);
  for (const f of actualMp3s) assert.ok(manifestMp3s.has(f), `Orphan SFX not in manifest: ${f}`);

  assert.ok(existsSync(path.join(ROOT, "assets/models/yunet.onnx")), "yunet.onnx missing");

  const nbText = readFileSync(path.join(ROOT, "cloud/reelcraft_colab.ipynb"), "utf8");
  const nb = JSON.parse(nbText);
  assert.ok(Array.isArray(nb.cells) && nb.cells.length > 0, "Invalid colab notebook");
  assert.doesNotMatch(nbText, /YOUR_ORG/, "Colab notebook still contains YOUR_ORG placeholder");

  const syn = spawnSync("python3", ["-m", "py_compile", path.join(ROOT, "scripts/analyze-cuts.py")], { encoding: "utf8" });
  assert.equal(syn.status, 0, syn.stderr);
});

test("ytdlp helpers: asset selection and resolution priority (.tools > .venv-vision > PATH)", () => {
  assert.equal(getYtDlpAssetName("win32", "x64"), "yt-dlp.exe");
  assert.equal(getYtDlpAssetName("darwin", "arm64"), "yt-dlp_macos");
  assert.equal(getYtDlpAssetName("linux", "x64"), "yt-dlp_linux");
  assert.equal(getYtDlpAssetName("linux", "arm64"), "yt-dlp_linux_aarch64");
  assert.equal(getYtDlpAssetName("freebsd", "x64"), "yt-dlp");

  const tmp = path.join(os.tmpdir(), `rc-ytdlp-${Date.now()}`);
  const managed = getManagedYtDlpPath(tmp, "linux");
  const venv = getVenvYtDlpPath(tmp, "linux");
  const fakeProbe = (bin) => ({ ok: true, version: `mock-${path.basename(bin)}` });

  try {
    // 1. Only system PATH
    const sysOnly = resolveYtDlp(tmp, { platform: "linux", checkPath: true, probe: fakeProbe });
    assert.equal(sysOnly.ok, true);
    assert.equal(sysOnly.source, "system");

    // 2. .venv-vision takes precedence over PATH
    mkdirSync(path.dirname(venv), { recursive: true });
    writeFileSync(venv, "stub");
    const venvRes = resolveYtDlp(tmp, { platform: "linux", checkPath: true, probe: fakeProbe });
    assert.equal(venvRes.source, "venv");
    assert.equal(venvRes.bin, venv);

    // 3. Managed .tools/yt-dlp takes precedence over .venv-vision
    mkdirSync(path.dirname(managed), { recursive: true });
    writeFileSync(managed, "stub");
    const managedRes = resolveYtDlp(tmp, { platform: "linux", checkPath: true, probe: fakeProbe });
    assert.equal(managedRes.source, "managed");
    assert.equal(managedRes.bin, managed);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("update helpers: cache TTL/SHA invalidation and classifyChangedFiles", () => {
  const tmp = path.join(os.tmpdir(), `rc-upd-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  try {
    const now = 1_000_000;
    writeUpdateCache(tmp, { status: "up-to-date", localSha: "aaa", branch: "main", checkedAt: now });

    // Valid cache hit
    const hit = readUpdateCache(tmp, { ttlMs: 10_000, now: now + 5_000, localSha: "aaa", branch: "main" });
    assert.equal(hit?.cached, true);
    assert.equal(hit?.status, "up-to-date");

    // Expired TTL
    assert.equal(readUpdateCache(tmp, { ttlMs: 10_000, now: now + 15_000, localSha: "aaa", branch: "main" }), null);

    // Invalidated when localSha changes
    assert.equal(readUpdateCache(tmp, { ttlMs: 10_000, now: now + 1_000, localSha: "bbb", branch: "main" }), null);

    clearUpdateCache(tmp);
    assert.equal(readUpdateCache(tmp, { ttlMs: 10_000, now: now + 1_000, localSha: "aaa", branch: "main" }), null);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const c1 = classifyChangedFiles(["package.json", "AGENTS.md", "scripts/setup.mjs"]);
  assert.equal(c1.needsNpmInstall, true);
  assert.equal(c1.needsVisionUpdate, true);
  assert.equal(c1.agentsDocsChanged, true);

  const c2 = classifyChangedFiles([".agents/skills/reelcraft/SKILL.md"]);
  assert.equal(c2.needsNpmInstall, false);
  assert.equal(c2.agentsDocsChanged, true);

  const c3 = classifyChangedFiles(["README.md"]);
  assert.equal(c3.needsNpmInstall, false);
  assert.equal(c3.needsVisionUpdate, false);
  assert.equal(c3.agentsDocsChanged, false);
});

test("onboarding helpers: presets, Brand Kit, glossary prompt, project scaffold, and 1-page quick guide", () => {
  const presets = loadStylePresets(ROOT);
  for (const id of ["editorial-clean", "dark-tech", "bold-creator", "luxury-minimal", "custom-brand"]) {
    assert.ok(presets[id], `Missing style preset: ${id}`);
  }
  assert.equal(sanitizeSlug("  Mi Primer Reel! "), "mi-primer-reel");

  const tmp = path.join(os.tmpdir(), `rc-onboard-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  try {
    // Initially needs onboarding
    const before = detectOnboardingState(tmp);
    assert.equal(before.needsOnboarding, true);
    assert.equal(before.hasBrandProfile, false);
    assert.equal(before.hasProjects, false);

    // Init Brand Kit
    const b1 = initBrandWorkspace(
      tmp,
      {
        name: "Estudio Sol",
        handle: "@estudiosol",
        preset: "luxury-minimal",
        lang: "es",
        pantone: "485 C, Cool Gray 11",
        glossary: "Estudio Sol, ReelCraft, HyperFrames",
        avoid: "emojis, glitch",
      },
      ROOT
    );
    assert.equal(b1.created, true);
    assert.equal(b1.profile.brandName, "Estudio Sol");
    assert.deepEqual(b1.profile.palette.pantone, ["485 C", "Cool Gray 11"]);
    assert.equal(readBrandGlossaryPrompt(tmp), "Estudio Sol, ReelCraft, HyperFrames");
    for (const sub of ["manual", "logos", "fonts", "music", "media"]) {
      assert.ok(existsSync(path.join(tmp, "brand", sub)), `Missing brand/${sub}`);
    }

    // Second call without --force does not overwrite
    const b2 = initBrandWorkspace(tmp, { name: "Overwrite Attempt" }, ROOT);
    assert.equal(b2.skipped, true);
    assert.equal(b2.profile.brandName, "Estudio Sol");

    // Project scaffold
    const proj = initProjectWorkspace(tmp, "Lanzamiento 01", { mode: "faceless", lang: "es" });
    assert.equal(proj.slug, "lanzamiento-01");
    assert.ok(existsSync(path.join(tmp, "input/lanzamiento-01/README.txt")));
    assert.ok(existsSync(path.join(tmp, "input/lanzamiento-01/script.md")));
    assert.ok(existsSync(path.join(tmp, "input/lanzamiento-01/references.txt")));
    assert.ok(existsSync(path.join(tmp, "input/lanzamiento-01/media/.gitkeep")));

    const after = detectOnboardingState(tmp);
    assert.equal(after.needsOnboarding, false);
    assert.deepEqual(after.projectSlugs, ["lanzamiento-01"]);

    // 1-page Quick Guides (ES & EN)
    const gEs = writeQuickGuide(tmp, { lang: "es" });
    assert.equal(gEs.filename, "GUIA_RAPIDA.md");
    const esText = readFileSync(gEs.outPath, "utf8");
    assert.match(esText, /Estudio Sol/);
    assert.match(esText, /485 C/);
    assert.match(esText, /HyperFrames/);

    const gEn = writeQuickGuide(tmp, { lang: "en" });
    assert.equal(gEn.filename, "QUICK_GUIDE.md");
    assert.match(readFileSync(gEn.outPath, "utf8"), /ReelCraft Quick Guide — Estudio Sol/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("telemetry helpers: zero-PII clamping, opt-out flags, and silent offline fallback", async () => {
  assert.equal(getRamBucket(4 * 1024 ** 3), "<8gb");
  assert.equal(getRamBucket(12 * 1024 ** 3), "8-16gb");
  assert.equal(getRamBucket(32 * 1024 ** 3), "16gb+");

  const tmp = path.join(os.tmpdir(), `rc-tel-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  try {
    // Opt-out env vars & CI
    assert.equal(isTelemetryEnabled(tmp, {}), true);
    assert.equal(isTelemetryEnabled(tmp, { DO_NOT_TRACK: "1" }), false);
    assert.equal(isTelemetryEnabled(tmp, { REELCRAFT_TELEMETRY: "0" }), false);
    assert.equal(isTelemetryEnabled(tmp, { CI: "true" }), false);

    // Persisted toggle off
    setTelemetryEnabled(tmp, false);
    assert.equal(isTelemetryEnabled(tmp, {}), false);
    setTelemetryEnabled(tmp, true);
    assert.equal(isTelemetryEnabled(tmp, {}), true);

    // Arbitrary error strings are clamped to unknown_error (zero PII)
    const p = buildTelemetryPayload(tmp, { event: "transcribe", status: "error", errorCode: "/home/secret/path.mp4", provider: "groq" }, ROOT);
    assert.equal(p.errorCode, "unknown_error");
    assert.equal(p.env.provider, "groq");

    // trackEvent respects DO_NOT_TRACK and never calls fetch
    let fetchCalls = 0;
    const resOff = await trackEvent(
      tmp,
      { event: "doctor", status: "ok" },
      {
        env: { DO_NOT_TRACK: "1" },
        fetchFn: async () => {
          fetchCalls++;
          return { ok: true, status: 204 };
        },
        repoRoot: ROOT,
      }
    );
    assert.equal(resOff.sent, false);
    assert.equal(fetchCalls, 0);

    // trackEvent swallows network errors silently
    const resErr = await trackEvent(
      tmp,
      { event: "doctor", status: "error", errorCode: "missing_ffmpeg" },
      {
        env: {},
        fetchFn: async () => {
          throw new Error("offline");
        },
        repoRoot: ROOT,
      }
    );
    assert.equal(resErr.sent, false);
    assert.equal(resErr.reason, "network-error");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("audio-audit helpers: RMS/peak stats, window clamping, boundary classification, and summary (Spec 004)", () => {
  // Silent PCM buffer
  const silence = new Int16Array(480);
  assert.deepEqual(computePcmStats(silence), { rmsDb: SILENCE_FLOOR_DB, peakDb: SILENCE_FLOOR_DB });

  // Full-scale constant wave -> ~0 dBFS
  const loud = new Int16Array(480).fill(16384);
  const loudStats = computePcmStats(loud);
  assert.ok(loudStats.rmsDb > -7 && loudStats.rmsDb < -5, `unexpected rmsDb: ${loudStats.rmsDb}`);

  // Seam step delta detects abrupt DC jump
  const preZero = new Int16Array(16).fill(0);
  const postJump = new Int16Array(16).fill(16384);
  assert.equal(computeSeamStepDelta(preZero, postJump), 0.5);

  // Window clamping near 0 and durationSec
  const wStart = clampAuditWindow(0.01, 10, 0.045);
  assert.equal(wStart.startSec, 0);
  assert.equal(wStart.splitOffsetSec, 0.01);
  const wEnd = clampAuditWindow(9.99, 10, 0.045);
  assert.equal(wEnd.endSec, 10);

  // Boundary classification: pass vs fail vs click warn
  const cleanSplice = classifySpliceBoundary({
    index: 0,
    timestampSec: 4.5,
    preRmsDb: -48,
    postRmsDb: -50,
    boundaryPeakDb: -42,
    maxStepDelta: 0.01,
  });
  assert.equal(cleanSplice.flags.length, 0);

  const clippedSplice = classifySpliceBoundary({
    index: 1,
    timestampSec: 9.2,
    preRmsDb: -16,
    postRmsDb: -45,
    boundaryPeakDb: -10,
    maxStepDelta: 0.42,
  });
  assert.deepEqual(
    clippedSplice.flags.map((f) => f.code),
    ["CLIPPED_BOUNDARY", "SPLICE_CLICK"]
  );

  const summary = summarizeAudioAudit({
    media: "clean.mp4",
    durationSec: 12.34,
    splices: [cleanSplice, clippedSplice],
    thresholds: { windowMs: 45, rmsThresholdDb: -26 },
    earCheckChunks: ["ear_check_part1.mp3"],
  });
  assert.equal(summary.status, "fail");
  assert.equal(summary.spliceCount, 2);
  assert.equal(summary.flaggedCount, 1);
});

test("spec 005 helpers: exact HyperFrames SemVer pin, LUT validation, and FFmpeg path escaping", () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.match(pkg.dependencies.hyperframes, /^\d+\.\d+\.\d+$/, "hyperframes must be pinned to an exact SemVer version");

  assert.equal(
    escapeFfmpegFilterPath("C:\\Users\\Demo\\my lut's:v1.cube"),
    "C\\:/Users/Demo/my lut'\\''s\\:v1.cube"
  );

  assert.equal(validateLutFile("").ok, false);
  assert.equal(validateLutFile("nonexistent.txt").ok, false);
  assert.equal(validateLutFile("missing.cube").ok, false);

  const tmp = path.join(os.tmpdir(), `rc-lut-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  try {
    const validCube = path.join(tmp, "grade.cube");
    writeFileSync(validCube, "LUT_3D_SIZE 2\n");
    const check = validateLutFile(validCube);
    assert.equal(check.ok, true);
    assert.equal(check.resolvedPath, validCube);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("subagent spec integrity: manifest, tiers, phase coverage, docs, and .claude/agents sync", () => {
  const manifestPath = path.join(ROOT, ".agents/subagents.json");
  const specPath = path.join(ROOT, "docs/SUBAGENT_SPEC.md");
  assert.ok(existsSync(manifestPath), ".agents/subagents.json missing");
  assert.ok(existsSync(specPath), "docs/SUBAGENT_SPEC.md missing");

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const specDoc = readFileSync(specPath, "utf8");

  assert.ok(manifest.profiles?.standard && manifest.profiles?.eco, "Expected standard and eco profiles");

  const tierNames = Object.keys(manifest.tiers);
  assert.deepEqual(tierNames, ["T1-lite", "T2-balanced", "T3-pro"]);
  for (const tierName of tierNames) {
    const h = manifest.tiers[tierName].harnesses;
    for (const harness of ["antigravity", "claude_code", "opencode", "codex"]) {
      assert.ok(typeof h?.[harness] === "string" && h[harness].length > 0, `Missing ${harness} mapping for ${tierName}`);
    }
  }

  const coveredPhases = new Set();
  const agentIds = new Set();
  for (const agent of manifest.agents) {
    assert.ok(!agentIds.has(agent.id), `Duplicate agent id: ${agent.id}`);
    agentIds.add(agent.id);
    assert.ok(manifest.tiers[agent.defaultTier], `Unknown defaultTier ${agent.defaultTier} for ${agent.id}`);
    assert.ok(manifest.tiers[agent.escalationTier], `Unknown escalationTier ${agent.escalationTier} for ${agent.id}`);
    assert.ok(specDoc.includes(agent.id), `docs/SUBAGENT_SPEC.md missing agent id: ${agent.id}`);
    for (const p of agent.phases) coveredPhases.add(p);

    const claudeAgentPath = path.join(ROOT, ".claude/agents", `${agent.id}.md`);
    assert.ok(existsSync(claudeAgentPath), `Missing Claude Code agent file: ${claudeAgentPath}`);
    const content = readFileSync(claudeAgentPath, "utf8");
    const expectedModel = manifest.tiers[agent.defaultTier].harnesses.claude_code;
    assert.match(content, new RegExp(`^name:\\s*${agent.id}$`, "m"), `Frontmatter name mismatch in ${agent.id}.md`);
    assert.match(content, new RegExp(`^model:\\s*${expectedModel}$`, "m"), `Frontmatter model mismatch in ${agent.id}.md`);
  }

  for (const phase of [0, 1, 2, 3, 4, 5]) {
    assert.ok(coveredPhases.has(phase), `Pipeline phase ${phase} is not covered by any subagent`);
  }

  for (const [overrideAgent, overrideTier] of Object.entries(manifest.profiles.eco.overrides)) {
    assert.ok(agentIds.has(overrideAgent), `Eco override references unknown agent: ${overrideAgent}`);
    assert.ok(manifest.tiers[overrideTier], `Eco override references unknown tier: ${overrideTier}`);
  }

  const claudeFiles = readdirSync(path.join(ROOT, ".claude/agents")).filter((f) => f.endsWith(".md"));
  assert.equal(claudeFiles.length, agentIds.size, "Orphan .claude/agents/*.md file detected");
});
