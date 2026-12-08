import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TMP = path.join(os.tmpdir(), `reelcraft-pipeline-test-${Date.now()}`);
const FIX = path.join(TMP, "fixtures");
mkdirSync(FIX, { recursive: true });

function runNode(scriptRel, args = [], envExtra = {}) {
  return spawnSync("node", [path.join(ROOT, scriptRel), ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...envExtra },
  });
}

function ffmpeg(args) {
  const r = spawnSync("ffmpeg", ["-nostdin", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
  return r;
}

// Synthetic fixtures
const wavSpeech = path.join(FIX, "speech.wav");
ffmpeg([
  "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
  "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono:d=1",
  "-f", "lavfi", "-i", "sine=frequency=520:duration=1",
  "-filter_complex", "[0:a][1:a][2:a]concat=n=3:v=0:a=1[a]",
  "-map", "[a]", "-ar", "48000", "-ac", "1", wavSpeech,
]);

const wavSilent = path.join(FIX, "silent.wav");
ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono:d=2", "-ar", "48000", "-ac", "1", wavSilent]);

const wavContinuous = path.join(FIX, "continuous.wav");
ffmpeg(["-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-ar", "48000", "-ac", "1", wavContinuous]);

const mp4Raw = path.join(FIX, "raw.mp4");
ffmpeg([
  "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=4",
  "-f", "lavfi", "-i", "sine=frequency=440:duration=4",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", mp4Raw,
]);

const mp4Short = path.join(FIX, "short.mp4");
ffmpeg([
  "-f", "lavfi", "-i", "testsrc2=size=320x568:rate=30:duration=2",
  "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", mp4Short,
]);

const mp4Black = path.join(FIX, "with_black.mp4");
ffmpeg([
  "-f", "lavfi", "-i", "testsrc2=size=320x568:rate=30:duration=1",
  "-f", "lavfi", "-i", "color=c=black:s=320x568:r=30:d=0.5",
  "-f", "lavfi", "-i", "testsrc2=size=320x568:rate=30:duration=1",
  "-f", "lavfi", "-i", "sine=frequency=440:duration=2.5",
  "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]",
  "-map", "[v]", "-map", "3:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", mp4Black,
]);

const mp4NoAudio = path.join(FIX, "no_audio.mp4");
ffmpeg([
  "-f", "lavfi", "-i", "testsrc2=size=320x568:rate=30:duration=2",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", mp4NoAudio,
]);

test("doctor.mjs: runs cleanly with exit 0", () => {
  const r = runNode("scripts/doctor.mjs");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /ReelCraft Environment Doctor/);
});

test("CLI usage validation: missing required args exit 1 with Usage message", () => {
  for (const s of [
    "scripts/fetch-reference.mjs",
    "scripts/transcribe.mjs",
    "scripts/clean-audio.mjs",
    "scripts/cut-video.mjs",
    "scripts/verify-render.mjs",
  ]) {
    const r = runNode(s, []);
    assert.equal(r.status, 1, `${s} should exit 1 with no args`);
    assert.match(r.stderr, /Usage:/i);
  }
});

test("transcribe.mjs: rejects invalid provider, missing local binary, and supports --out <dir>", () => {
  const rBad = runNode("scripts/transcribe.mjs", [wavSpeech, "--out", path.join(TMP, "tr-bad"), "--provider=foobar"]);
  assert.equal(rBad.status, 1);
  assert.match(rBad.stderr, /Invalid --provider/i);

  const rLocal = runNode(
    "scripts/transcribe.mjs",
    [wavSpeech, "--out", path.join(TMP, "tr-local"), "--provider=local"],
    { REELCRAFT_ROOT: TMP }
  );
  assert.equal(rLocal.status, 1);
  assert.match(rLocal.stderr, /whisper\.cpp binary not found|Missing Whisper model/i);
  assert.ok(!existsSync(path.join(FIX, "transcribe_16k.wav")), "Should not pollute input dir when --out <dir> is passed");
});

test("clean-audio.mjs: trims silence, handles continuous tone, fails cleanly on pure silence, and clears stale chunks", () => {
  const out = path.join(TMP, "clean-normal");
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "ear_check_part99.mp3"), "stale");

  const r = runNode("scripts/clean-audio.mjs", [wavSpeech, "--out", out]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(path.join(out, "voice.clean.wav")));
  assert.ok(existsSync(path.join(out, "ear_check_part1.mp3")));
  assert.ok(!existsSync(path.join(out, "ear_check_part99.mp3")), "Stale ear_check_part99.mp3 should be removed");

  const rCont = runNode("scripts/clean-audio.mjs", [wavContinuous, `--out=${path.join(TMP, "clean-cont")}`]);
  assert.equal(rCont.status, 0, rCont.stderr);

  const rSil = runNode("scripts/clean-audio.mjs", [wavSilent, `--out=${path.join(TMP, "clean-sil")}`]);
  assert.equal(rSil.status, 1);
  assert.match(rSil.stderr, /No speech detected above -42 dB/i);

  const rNan = runNode("scripts/clean-audio.mjs", [wavSpeech, `--out=${path.join(TMP, "clean-nan")}`, "--max-silence=abc"]);
  assert.equal(rNan.status, 1);
  assert.match(rNan.stderr, /Invalid --max-silence/i);
});

test("cut-video.mjs: cuts multi-segment & single-segment, rejects empty/invalid segments cleanly", () => {
  const out = path.join(TMP, "cut-normal");
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "ear_check_part5.mp3"), "stale");
  const segFile = path.join(out, "segments.json");
  writeFileSync(segFile, JSON.stringify([[0.5, 1.5], [2.0, 3.5]]));

  const r = runNode("scripts/cut-video.mjs", [mp4Raw, "--segments", segFile, "--out", out]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(path.join(out, "clean.mp4")));
  assert.ok(existsSync(path.join(out, "ear_check_part1.mp3")));
  assert.ok(!existsSync(path.join(out, "ear_check_part5.mp3")));
  assert.deepEqual(JSON.parse(readFileSync(path.join(out, "splices.json"), "utf8")), [1]);

  const probe = JSON.parse(
    spawnSync("ffprobe", ["-v", "quiet", "-print_format", "json", "-show_streams", path.join(out, "clean.mp4")], { encoding: "utf8" }).stdout
  );
  const v = probe.streams.find((s) => s.codec_type === "video");
  assert.equal(v.width, 1080);
  assert.equal(v.height, 1920);

  const emptySeg = path.join(TMP, "empty.json");
  writeFileSync(emptySeg, "[]");
  const rEmpty = runNode("scripts/cut-video.mjs", [mp4Raw, `--segments=${emptySeg}`, `--out=${path.join(TMP, "cut-empty")}`]);
  assert.equal(rEmpty.status, 1);
  assert.match(rEmpty.stderr, /non-empty JSON array/i);

  const badSeg = path.join(TMP, "bad.json");
  writeFileSync(badSeg, JSON.stringify([[2.0, 1.0]]));
  const rBad = runNode("scripts/cut-video.mjs", [mp4Raw, `--segments=${badSeg}`, `--out=${path.join(TMP, "cut-bad")}`]);
  assert.equal(rBad.status, 1);
  assert.match(rBad.stderr, /Invalid segment/i);
});

test("verify-render.mjs: verifies clean video, exports ear-check MP3, cleans stale frames, detects black frames, handles no-audio", () => {
  const audit = path.join(TMP, "audit-reuse");
  const r1 = runNode("scripts/verify-render.mjs", [mp4Raw, "--out", audit]);
  assert.equal(r1.status, 0, r1.stderr);
  assert.match(r1.stdout, /Black frames:\s+0 ✓/);
  assert.match(r1.stdout, /Loudness:\s+[-\d.]+\s+LUFS/);
  assert.ok(existsSync(path.join(audit, "audit_contact_sheet.jpg")));
  assert.ok(existsSync(path.join(audit, "ear_check_part1.mp3")));
  const frames4s = readdirSync(path.join(audit, "frames")).length;
  assert.equal(frames4s, 4);

  // Re-run with shorter 2s video in same audit dir — stale frames must be cleared
  const r2 = runNode("scripts/verify-render.mjs", [mp4Short, "--out", audit]);
  assert.equal(r2.status, 0, r2.stderr);
  const frames2s = readdirSync(path.join(audit, "frames")).length;
  assert.equal(frames2s, 2, `Expected stale frames to be cleared (2 frames), found ${frames2s}`);

  // Video with black frames exits 2
  const rBlack = runNode("scripts/verify-render.mjs", [mp4Black, `--out=${path.join(TMP, "audit-black")}`]);
  assert.equal(rBlack.status, 2);
  assert.match(rBlack.stdout, /Black frames:\s+[1-9]\d* ✗/);

  // Video without audio succeeds gracefully
  const rNoAudio = runNode("scripts/verify-render.mjs", [mp4NoAudio, `--out=${path.join(TMP, "audit-noaudio")}`]);
  assert.equal(rNoAudio.status, 0, rNoAudio.stderr);
  assert.match(rNoAudio.stdout, /Audio:\s+none/);
});

test("analyze-cuts.py: handles missing video cleanly and outputs face_audit.json in nested directory", (t) => {
  const candidates = [path.join(ROOT, ".venv-vision/bin/python"), "python3"];
  const py = candidates.find((bin) => {
    if (bin !== "python3" && !existsSync(bin)) return false;
    return spawnSync(bin, ["-c", "import cv2"], { encoding: "utf8" }).status === 0;
  });

  if (!py) {
    t.skip("OpenCV (cv2) not installed locally; runs automatically in CI or after `npm run setup -- --vision`");
    return;
  }

  const script = path.join(ROOT, "scripts/analyze-cuts.py");
  const splicesFile = path.join(TMP, "splices.json");
  writeFileSync(splicesFile, JSON.stringify([1.0]));

  // Missing video should exit 1 with clear error (no ZeroDivisionError)
  const rMissing = spawnSync(py, [script, path.join(TMP, "does_not_exist.mp4"), splicesFile], { encoding: "utf8" });
  assert.equal(rMissing.status, 1);
  assert.match(rMissing.stderr, /Failed to open video/i);
  assert.doesNotMatch(rMissing.stderr, /ZeroDivisionError/);

  // Real synthetic video + nested output path
  const nestedOut = path.join(TMP, "nested/vision/face_audit.json");
  const rOk = spawnSync(py, [script, mp4Short, splicesFile, nestedOut], { encoding: "utf8" });
  assert.equal(rOk.status, 0, rOk.stderr);
  assert.ok(existsSync(nestedOut));
  const audit = JSON.parse(readFileSync(nestedOut, "utf8"));
  assert.equal(audit.width, 320);
  assert.equal(audit.height, 568);
  assert.equal(audit.splices.length, 1);
  assert.equal(audit.splices[0].time, 1.0);
});

test("check-update.mjs & update.mjs: detects remote commits, guards dirty tree, fast-forwards cleanly, and flags AGENTS.md changes", () => {
  const bareDir = path.join(TMP, "remote.git");
  const seedDir = path.join(TMP, "seed");
  const cloneDir = path.join(TMP, "clone");

  const gitRun = (cwd, args) => {
    const r = spawnSync("git", args, {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.com",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.com",
      },
    });
    assert.equal(r.status, 0, `git ${args.join(" ")} failed: ${r.stderr}`);
    return r;
  };

  mkdirSync(bareDir, { recursive: true });
  gitRun(bareDir, ["init", "--bare", "-b", "main"]);

  mkdirSync(seedDir, { recursive: true });
  gitRun(seedDir, ["init", "-b", "main"]);
  writeFileSync(path.join(seedDir, ".gitignore"), ".cache/\n.tools/\n");
  writeFileSync(path.join(seedDir, "AGENTS.md"), "# v1\n");
  writeFileSync(path.join(seedDir, "package.json"), JSON.stringify({ name: "tmp", dependencies: { hyperframes: "^0.9.53" } }));
  gitRun(seedDir, ["add", "."]);
  gitRun(seedDir, ["commit", "-m", "initial"]);
  gitRun(seedDir, ["remote", "add", "origin", bareDir]);
  gitRun(seedDir, ["push", "-u", "origin", "main"]);

  gitRun(TMP, ["clone", bareDir, cloneDir]);

  // 1. Up-to-date check
  const c1 = runNode("scripts/check-update.mjs", ["--force", "--json"], { REELCRAFT_ROOT: cloneDir });
  assert.equal(c1.status, 0, c1.stderr);
  assert.equal(JSON.parse(c1.stdout).status, "up-to-date");

  // 2. Push new commit modifying AGENTS.md to remote
  writeFileSync(path.join(seedDir, "AGENTS.md"), "# v2\n");
  gitRun(seedDir, ["add", "AGENTS.md"]);
  gitRun(seedDir, ["commit", "-m", "update agents doc"]);
  gitRun(seedDir, ["push", "origin", "main"]);

  // 3. check-update and update --check detect update-available
  const c2 = runNode("scripts/check-update.mjs", ["--force", "--json"], { REELCRAFT_ROOT: cloneDir });
  assert.equal(c2.status, 0, c2.stderr);
  assert.equal(JSON.parse(c2.stdout).status, "update-available");

  const uCheck = runNode("scripts/update.mjs", ["--check", "--json"], { REELCRAFT_ROOT: cloneDir });
  assert.equal(uCheck.status, 0, uCheck.stderr);
  assert.equal(JSON.parse(uCheck.stdout).status, "update-available");

  // 4. Dirty working tree aborts safely
  writeFileSync(path.join(cloneDir, "AGENTS.md"), "# local uncommitted edit\n");
  const uDirty = runNode("scripts/update.mjs", ["--skip-ytdlp", "--json"], { REELCRAFT_ROOT: cloneDir });
  assert.equal(uDirty.status, 1);
  assert.match(uDirty.stdout, /uncommitted changes/i);

  // 5. Clean working tree fast-forwards and flags agentsDocsChanged
  gitRun(cloneDir, ["checkout", "--", "AGENTS.md"]);
  const uOk = runNode("scripts/update.mjs", ["--skip-ytdlp", "--json"], { REELCRAFT_ROOT: cloneDir });
  assert.equal(uOk.status, 0, uOk.stderr);
  const summary = JSON.parse(uOk.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.updatedRepo, true);
  assert.equal(summary.agentsDocsChanged, true);
  assert.equal(readFileSync(path.join(cloneDir, "AGENTS.md"), "utf8"), "# v2\n");

  // 6. Now up to date again
  const c3 = runNode("scripts/check-update.mjs", ["--force", "--json"], { REELCRAFT_ROOT: cloneDir });
  assert.equal(c3.status, 0, c3.stderr);
  assert.equal(JSON.parse(c3.stdout).status, "up-to-date");
});

test("onboarding CLIs & doctor handoff: init-brand, init-project, generate-guide, and [AGENT NEXT STEP] cue", () => {
  const ws = path.join(TMP, "creator-ws");
  mkdirSync(ws, { recursive: true });

  // 1. Fresh workspace -> doctor prints [AGENT NEXT STEP — GUIDED ONBOARDING]
  const dBefore = runNode("scripts/doctor.mjs", [], { REELCRAFT_ROOT: ws });
  assert.equal(dBefore.status, 0, dBefore.stderr);
  assert.match(dBefore.stdout, /\[AGENT NEXT STEP — GUIDED ONBOARDING\]/);

  // 2. init-brand + init-project + generate-guide
  const rBrand = runNode("scripts/init-brand.mjs", [
    "--name=Cafe Nube",
    "--handle=@cafenube",
    "--preset=dark-tech",
    "--pantone=1655 C",
    "--glossary=Cafe Nube,Espresso Tonic",
    "--lang=es",
    `--root=${ws}`,
    "--json",
  ]);
  assert.equal(rBrand.status, 0, rBrand.stderr);
  assert.equal(JSON.parse(rBrand.stdout).created, true);

  const rProj = runNode("scripts/init-project.mjs", ["reel-cafe", "--mode=talking-head", "--lang=es", `--root=${ws}`, "--json"]);
  assert.equal(rProj.status, 0, rProj.stderr);
  assert.equal(JSON.parse(rProj.stdout).slug, "reel-cafe");

  const rGuide = runNode("scripts/generate-guide.mjs", ["--lang=es", `--root=${ws}`, "--json"]);
  assert.equal(rGuide.status, 0, rGuide.stderr);
  assert.equal(JSON.parse(rGuide.stdout).filename, "GUIA_RAPIDA.md");
  assert.ok(existsSync(path.join(ws, "GUIA_RAPIDA.md")));

  // 3. Configured workspace -> doctor no longer emits onboarding handoff warning
  const dAfter = runNode("scripts/doctor.mjs", [], { REELCRAFT_ROOT: ws });
  assert.equal(dAfter.status, 0, dAfter.stderr);
  assert.doesNotMatch(dAfter.stdout, /\[AGENT NEXT STEP — GUIDED ONBOARDING\]/);
  assert.match(dAfter.stdout, /Creator Brand Kit \(brand\/\)\s+configured \(1 project\(s\) in input\/\)/);

  // 4. telemetry CLI toggle & report-issue sanitized output
  const tOff = runNode("scripts/telemetry.mjs", ["off", `--root=${ws}`, "--json"]);
  assert.equal(tOff.status, 0, tOff.stderr);
  assert.equal(JSON.parse(tOff.stdout).enabled, false);

  const rIssue = runNode("scripts/report-issue.mjs", [`--root=${ws}`, "--json"]);
  assert.equal(rIssue.status, 0, rIssue.stderr);
  const diag = JSON.parse(rIssue.stdout);
  assert.equal(diag.onboarding.hasBrandKit, true);
  assert.equal(diag.onboarding.projectCount, 1);
  assert.equal(diag.telemetryEnabled, false);
});

test("audit-audio.mjs: passes clean silence cuts, flags mid-tone clipped boundaries, and integrates with clean-audio splices.json (Spec 004)", () => {
  // 1. Clean-audio generates splices.json and passes audit-audio.mjs cleanly
  const outClean = path.join(TMP, "audit-clean-out");
  const rClean = runNode("scripts/clean-audio.mjs", [wavSpeech, `--out=${outClean}`]);
  assert.equal(rClean.status, 0, rClean.stderr);
  assert.ok(existsSync(path.join(outClean, "splices.json")));

  const rAuditClean = runNode("scripts/audit-audio.mjs", [
    path.join(outClean, "voice.clean.wav"),
    `--splices=${path.join(outClean, "splices.json")}`,
    `--out=${outClean}`,
    "--strict",
  ]);
  assert.equal(rAuditClean.status, 0, rAuditClean.stderr);
  const cleanReport = JSON.parse(readFileSync(path.join(outClean, "audio_audit.json"), "utf8"));
  assert.equal(cleanReport.status, "pass");
  assert.equal(cleanReport.flaggedCount, 0);
  assert.ok(cleanReport.earCheckChunks.includes("ear_check_part1.mp3"));

  // 2. Continuous loud sine wave with a splice right in the middle -> flagged CLIPPED_BOUNDARY and fails --strict
  const outClipped = path.join(TMP, "audit-clipped-out");
  mkdirSync(outClipped, { recursive: true });
  const clippedSplices = path.join(outClipped, "splices.json");
  writeFileSync(clippedSplices, JSON.stringify([0.75]));

  const rAuditClipped = runNode("scripts/audit-audio.mjs", [
    wavContinuous,
    `--splices=${clippedSplices}`,
    `--out=${outClipped}`,
    "--strict",
  ]);
  assert.equal(rAuditClipped.status, 1);
  const clippedReport = JSON.parse(readFileSync(path.join(outClipped, "audio_audit.json"), "utf8"));
  assert.equal(clippedReport.status, "fail");
  assert.equal(clippedReport.flaggedCount, 1);
  assert.ok(clippedReport.splices[0].flags.some((f) => f.code === "CLIPPED_BOUNDARY"));
});

test("cut-video.mjs --lut & HyperFrames CLI contract guard (Spec 005)", () => {
  // 1. Minimal valid 2x2x2 identity 3D LUT inside a folder with spaces in its name
  const lutDir = path.join(TMP, "my luts");
  mkdirSync(lutDir, { recursive: true });
  const identityLut = path.join(lutDir, "identity rec709.cube");
  writeFileSync(
    identityLut,
    [
      "TITLE \"Identity\"",
      "LUT_3D_SIZE 2",
      "0.0 0.0 0.0",
      "1.0 0.0 0.0",
      "0.0 1.0 0.0",
      "1.0 1.0 0.0",
      "0.0 0.0 1.0",
      "1.0 0.0 1.0",
      "0.0 1.0 1.0",
      "1.0 1.0 1.0",
      "",
    ].join("\n")
  );

  const outLut = path.join(TMP, "cut-lut-out");
  const segFile = path.join(FIX, "lut-segments.json");
  writeFileSync(segFile, JSON.stringify([[0, 0.8]]));

  const rLut = runNode("scripts/cut-video.mjs", [
    mp4Short,
    `--segments=${segFile}`,
    `--out=${outLut}`,
    `--lut=${identityLut}`,
  ]);
  assert.equal(rLut.status, 0, rLut.stderr);
  assert.ok(existsSync(path.join(outLut, "clean.mp4")));

  // Invalid LUT fails fast before FFmpeg
  const rBadLut = runNode("scripts/cut-video.mjs", [
    mp4Short,
    `--segments=${segFile}`,
    `--out=${outLut}`,
    "--lut=nonexistent.cube",
  ]);
  assert.equal(rBadLut.status, 1);
  assert.match(rBadLut.stderr, /LUT file not found/i);

  // 2. HyperFrames CLI contract guard (mandatory in CI or when node_modules is installed)
  const hfBin = path.join(ROOT, "node_modules", ".bin", process.platform === "win32" ? "hyperframes.cmd" : "hyperframes");
  if (existsSync(hfBin) || process.env.CI) {
    assert.ok(existsSync(hfBin), "hyperframes binary missing from node_modules/.bin");
    const hfVer = spawnSync(hfBin, ["--version"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(hfVer.status, 0, hfVer.stderr);
    const hfHelp = spawnSync(hfBin, ["--help"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(hfHelp.status, 0, hfHelp.stderr);
    const helpText = `${hfHelp.stdout}\n${hfHelp.stderr}`;
    for (const subcmd of ["lint", "check", "snapshot", "render", "browser"]) {
      assert.match(helpText, new RegExp(`\\b${subcmd}\\b`), `HyperFrames CLI missing required subcommand: ${subcmd}`);
    }
  }
});

test.after(() => {
  rmSync(TMP, { recursive: true, force: true });
});
