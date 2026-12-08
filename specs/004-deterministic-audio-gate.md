# Spec 004: Deterministic Audio Splice Audit & Text-Only Agent Ear Gate

- **Status:** Implemented
- **Created:** 2026-12-08
- **Updated:** 2026-12-08

## 1. Problem & Context
Phase 2 of ReelCraft currently enforces a **Mandatory Ear-Listening Gate** requiring the AI agent to listen directly to every `<= 40 s` MP3 chunk (`work/<slug>/ear_check_part*.mp3`) before moving to HyperFrames composition.

While multimodal agents with native audio file reading (e.g., Antigravity / Gemini) can satisfy this gate directly, **most code-focused CLI agents (Claude Code, Codex CLI, OpenCode) do not support native audio input in their tool loop**. As a result, those agents either get blocked, skip the gate silently (risking clipped syllables and audible pops), or force the user into an unstructured manual review.

Adding a **deterministic acoustic splice auditor** (`scripts/audit-audio.mjs`) turns audio cut quality into a verifiable, machine-readable gate — matching the determinism ReelCraft already achieves for safe-zones (`hyperframes check`), loudness (`-14 LUFS`), and black frames (`verify-render.mjs`).

## 2. Goals & Non-Goals
- **Goals:**
  - Build a zero-dependency (FFmpeg-powered) acoustic splice auditor (`scripts/audit-audio.mjs` + `scripts/lib/audio-audit.mjs`) that inspects every cut boundary in `clean.mp4` (Talking-Head) or `voice.clean.wav` (Faceless).
  - Detect clipped syllables (`CLIPPED_BOUNDARY`), abrupt waveform transients/clicks (`SPLICE_CLICK`), and unexpected long residual pauses (`RESIDUAL_PAUSE`) deterministically from audio signal metrics.
  - Export `splices.json` from `scripts/clean-audio.mjs` (in addition to `scripts/cut-video.mjs`) so both Talking-Head and Faceless modes share the exact same audit pipeline.
  - Define a clear, capability-aware **Ear-Listening Gate** contract in `AGENTS.md`:
    - Audio-capable agents: run `audit-audio.mjs` **and** listen to `ear_check_part*.mp3`.
    - Text-only agents: **must** run `audit-audio.mjs`, auto-fix flagged splice margins, and present `ear_check_part*.mp3` to the creator at Checkpoint 1 for optional quick human review (never claiming to have listened to audio).
- **Non-Goals:**
  - Replacing human/multimodal listening for subjective vocal delivery or editorial nuance.
  - Adding heavy ML audio classifiers or external paid APIs.

## 3. User Stories
- As a **creator using Claude Code or Codex**, I want ReelCraft to automatically detect clipped words and audio clicks at every jump cut so that my agent catches bad cuts without needing native audio input.
- As an **AI agent without audio reading tools**, I want a deterministic JSON audit (`audio_audit.json`) with exact splice timestamps and remediation hints so that I can adjust `segments.json` and re-cut before asking the user to approve Checkpoint 1.
- As a **multimodal AI agent**, I want `audio_audit.json` to pre-flag suspicious timestamps so my ear-check focuses immediately on high-risk splices.

## 4. Acceptance Criteria (Given / When / Then)

### AC-1: Clean Cuts Pass Deterministically
- **Given** a `clean.mp4` or `voice.clean.wav` cut strictly in `< -38 dB` silence valleys with `12 ms` micro-fades and its corresponding `splices.json`
- **When** `node scripts/audit-audio.mjs <media> --splices=<splices.json> --out=<dir>` runs
- **Then** it exits `0`, writes `audio_audit.json` with `"status": "pass"` and `"flaggedCount": 0`, and lists every splice with measured pre/post boundary RMS in dBFS.

### AC-2: Clipped Syllable Boundary Detection
- **Given** an audio/video file where a cut in `splices.json` occurs directly inside active speech (boundary window RMS `> -26 dBFS` within `±45 ms` of the splice timestamp)
- **When** `node scripts/audit-audio.mjs` runs
- **Then** the splice is flagged with `"code": "CLIPPED_BOUNDARY"`, `"severity": "fail"`, measured `preRmsDb` / `postRmsDb`, and a suggested remediation (`"expand_margin_into_silence"`), and the script exits `0` by default (or non-zero when `--strict` is passed) while setting `"status": "fail"` in `audio_audit.json`.

### AC-3: Faceless `clean-audio.mjs` Splice Parity
- **Given** a Faceless voiceover with trimmed silences processed by `scripts/clean-audio.mjs`
- **When** `clean-audio.mjs` completes
- **Then** it writes `work/<slug>/splices.json` (in the same numeric-array format as `cut-video.mjs`) so `audit-audio.mjs` works identically for both Talking-Head and Faceless modes.

### AC-4: Capability-Aware Agent Gate (`AGENTS.md`)
- **Given** an AI agent executing Phase 2
- **When** the agent does not have a native audio-listening tool
- **Then** `AGENTS.md` instructs it to: (1) run `audit-audio.mjs`, (2) fix any `CLIPPED_BOUNDARY` or `SPLICE_CLICK` flags by adjusting cut boundaries and re-running, and (3) explicitly present the `audio_audit.json` summary + `ear_check_part*.mp3` paths to the user in Checkpoint 1 without claiming to have listened to the audio.

### AC-5: Telemetry & Error Safety
- **Given** an invalid or missing media/splices file
- **When** `audit-audio.mjs` runs
- **Then** it exits `1` with a clear usage/error message and emits only a normalized zero-PII telemetry event (`event: "audit-audio"`).

## 5. Contracts & Architecture

### Files Created / Modified
- `[NEW]` `scripts/lib/audio-audit.mjs` — pure helpers for RMS/peak window calculation, threshold classification (`classifySpliceBoundary`), and summary formatting.
- `[NEW]` `scripts/audit-audio.mjs` — CLI entrypoint (`npm run audit-audio`).
- `[MODIFY]` `scripts/clean-audio.mjs` — emit `splices.json` alongside `voice.clean.wav`.
- `[MODIFY]` `package.json` — add `"audit-audio": "node scripts/audit-audio.mjs"`.
- `[MODIFY]` `AGENTS.md` — update Phase 2 Mandatory Ear-Listening Gate with capability-aware rules.
- `[MODIFY]` `scripts/lib/telemetry.mjs` — whitelist `audit-audio` event name.

### CLI Interface
```bash
node scripts/audit-audio.mjs <clean.mp4|voice.clean.wav> \
  --splices=<work/slug/splices.json> \
  --out=<work/slug> \
  [--window-ms=45] \
  [--rms-threshold=-26] \
  [--strict]
```

### Output Schema (`work/<slug>/audio_audit.json`)
```json
{
  "schema": 1,
  "media": "clean.mp4",
  "durationSec": 42.18,
  "spliceCount": 4,
  "flaggedCount": 1,
  "status": "fail",
  "thresholds": {
    "windowMs": 45,
    "rmsThresholdDb": -26
  },
  "splices": [
    {
      "index": 0,
      "timestampSec": 8.42,
      "preRmsDb": -44.2,
      "postRmsDb": -46.8,
      "boundaryPeakDb": -39.1,
      "flags": []
    },
    {
      "index": 1,
      "timestampSec": 17.95,
      "preRmsDb": -18.4,
      "postRmsDb": -41.0,
      "boundaryPeakDb": -11.2,
      "flags": [
        {
          "code": "CLIPPED_BOUNDARY",
          "severity": "fail",
          "side": "pre",
          "hint": "Cut ends inside active speech; extend segment end into a < -38 dB silence valley."
        }
      ]
    }
  ],
  "earCheckChunks": [
    "ear_check_part1.mp3",
    "ear_check_part2.mp3"
  ]
}
```

## 6. Edge Cases & Constraints
- **Zero splices (`[]`):** Single continuous segment with no internal cuts → exits `0` with `"status": "pass"`, `"spliceCount": 0`.
- **Splice near start/end (`< windowMs` from `0` or `duration`):** Clamp extraction window safely without failing FFmpeg.
- **No external dependencies:** Use FFmpeg PCM (`s16le`, mono, `48 kHz`) extraction into memory via `spawnSync` (capped per-splice window `<= 200 ms`, negligible RAM) so RMS and sample-delta click math are 100% deterministic and cross-platform.
- **Privacy:** `audio_audit.json` stays inside gitignored `work/<slug>/`; telemetry sends only `status` and normalized error codes.

## 7. Verification Plan
- **Unit tests (`tests/unit.test.mjs`):**
  - `classifySpliceBoundary` on silence-to-silence (`pass`), speech-to-silence (`CLIPPED_BOUNDARY` on `pre`), silence-to-speech (`CLIPPED_BOUNDARY` on `post`), and abrupt DC step (`SPLICE_CLICK`).
  - Window clamping near `0.0 s` and `durationSec`.
- **Integration tests (`tests/pipeline.test.mjs`):**
  - Generate synthetic FFmpeg audio with clean silence cuts → verify `audit-audio.mjs` reports `"status": "pass"`.
  - Generate synthetic FFmpeg audio cut mid-tone (`440 Hz` sine wave with no silence valley) → verify `audit-audio.mjs` flags `CLIPPED_BOUNDARY` and exits non-zero with `--strict`.
  - Verify `clean-audio.mjs` outputs `splices.json` and pipes cleanly into `audit-audio.mjs`.
