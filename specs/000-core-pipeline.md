# Spec 000: Core Vertical Video Pipeline (Retroactive Baseline)

- **Status:** Implemented
- **Created:** 2026-11-24
- **Updated:** 2026-12-03

## 1. Problem & Context
Creators need a deterministic, open-source, AI-agent-operable pipeline to turn raw camera footage (**Talking-Head**) or voiceovers (**Faceless**) into vertical short-form videos (`1080×1920`, `30 fps`, `-14 LUFS`) for TikTok, Instagram Reels, and YouTube Shorts without React/Remotion boilerplate.

## 2. Goals & Non-Goals
- **Goals:**
  - Unified 5-phase production contract (`AGENTS.md`, `CLAUDE.md`, `opencode.json`, `.agents/skills/reelcraft/`).
  - Audio-first forensic cutting with mandatory ear-listening MP3 gate (`<= 40 s` chunks).
  - OpenCV YuNet eye-line jump-cut audit and multicam scale alternation (`1.05× ↔ 1.14×`).
  - Universal multi-platform safe-zone enforcement (`top >= 290px`, centered `width <= 740px`, `bottom <= 1240px`).
  - Post-render forensic verification (0 black frames, `-14 LUFS`, 1fps audit contact sheet).
  - Shared media helpers in `scripts/lib/media.mjs` to avoid FFmpeg/FFprobe duplication.
- **Non-Goals:**
  - GUI timeline editor; ReelCraft is controlled via natural language through AI agents or CLI scripts.

## 3. Acceptance Criteria
- **AC-1 (Audio Cleanup):** `scripts/clean-audio.mjs` normalizes audio to `-14 LUFS`, trims silences above `--max-silence`, rejects pure silence with exit `1`, and exports `ear_check_part*.mp3` chunks clearing stale files first.
- **AC-2 (Talking-Head Cut):** `scripts/cut-video.mjs` validates `segments.json`, scales/crops to `1080×1920` 30fps (`-g 30`), normalizes audio, writes `splices.json`, and exports `ear_check_part*.mp3`.
- **AC-3 (Transcription):** `scripts/transcribe.mjs` supports `groq` and local `whisper.cpp`, merges subword tokens, flags spans `>= 1.2s` and low-confidence words `< 0.75`.
- **AC-4 (Eye-Line Audit):** `scripts/analyze-cuts.py` detects faces via `assets/models/yunet.onnx`, classifies `HIGH_TELEPORT` / `MEDIUM_JUMP`, and exits cleanly on missing/invalid videos.
- **AC-5 (Post-Render Verification):** `scripts/verify-render.mjs` checks streams, black frames (exit `2` if `> 0`), `ebur128` loudness, 1fps contact sheet, and ear-check chunks.

## 4. Contracts & Shared Modules
- `scripts/lib/cli.mjs`: `loadEnv`, `parseArgs`, `cleanMatchingFiles`, `computeTileGrid`.
- `scripts/lib/media.mjs`: `VOICE_CLEAN_FILTER`, `runOrExit`, `probeDuration`, `probeMedia`, `exportEarCheckChunks`, `buildContactSheet`.

## 5. Verification
- Covered by `tests/unit.test.mjs` and `tests/pipeline.test.mjs` (`npm test`) and `.github/workflows/test.yml`.
