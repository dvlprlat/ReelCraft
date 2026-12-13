# Changelog

All notable changes to **ReelCraft** are documented in this file.
Browse the interactive, searchable version at [reelcraft.dev/changelog](https://reelcraft.dev/changelog) (also available as JSON at [`/changelog.json`](https://reelcraft.dev/changelog.json) and Markdown at [`/changelog.md`](https://reelcraft.dev/changelog.md)).

## [v1.5.0] — 2026-12-12 — Subagent & Model-Tier Orchestration Spec (Spec 006)

### Added
- **Universal Subagent & Model-Tier Orchestration Spec (`docs/SUBAGENT_SPEC.md`, `.agents/subagents.json`, Spec 006)**: defines 7 specialized ad-hoc subagent roles (`ops-runner`, `style-analyst`, `audio-forensics`, `vision-splice-auditor`, `caption-linguist`, `hyperframes-composer`, `qa-reviewer`) across Phases 0–5 using portable abstract capability tiers (`T1-lite`, `T2-balanced`, `T3-pro`) mapped to floating aliases across Antigravity, Claude Code / Cowork, OpenCode, and Codex.
- **Configurable `standard` & `eco` Token-Saving Profiles**: reserves `T3-pro` exclusively for creative HyperFrames composition in `standard` mode, or starts Phase 4b at `T2-balanced` in `eco` mode with automatic escalation to `T3-pro` only if `qa-reviewer` fails.
- **Anti-Token-Drain Guardrails**: enforces artifact-first zero-dump handoffs in `work/<slug>/`, controlled escalation (start small, escalate once), conditional mode-aware spawning, safe parallelism, and a `T1-lite` micro-edit fast path for `/reelcraft edit`.
- **Native Claude Code Subagent Profiles (`.claude/agents/*.md`)**: added ready-to-use definitions for all 7 roles using floating aliases (`haiku`, `sonnet`, `opus`).
- **Automated Spec Integrity Tests (`tests/unit.test.mjs`)**: validates `.agents/subagents.json` schema, phase `0–5` coverage, multi-harness tier mappings, `docs/SUBAGENT_SPEC.md` references, and `.claude/agents/*.md` synchronization.

### Changed
- Updated `AGENTS.md`, `.agents/skills/reelcraft/SKILL.md`, and `specs/README.md` to integrate subagent delegation and model-tier routing rules.

---

## [v1.4.0] — 2026-12-08 — Deterministic Audio Splice Gate, HyperFrames Pinning & 3D LUT Support (Specs 004 & 005)

### Added
- **Deterministic Acoustic Splice Auditor (`npm run audit-audio`, `scripts/audit-audio.mjs`, `scripts/lib/audio-audit.mjs`, Spec 004)**: inspects `±45 ms` PCM windows around every splice in `splices.json` to flag clipped syllables (`CLIPPED_BOUNDARY`) and seam transients (`SPLICE_CLICK`), writing `work/<slug>/audio_audit.json` so text-only CLI agents (Claude Code, Codex, OpenCode) have a deterministic audio gate without requiring native audio input.
- **Faceless `splices.json` Parity (`scripts/clean-audio.mjs`)**: exports `splices.json` alongside `voice.clean.wav` so both Talking-Head and Faceless workflows share `audit-audio.mjs`.
- **Optional 3D LUT Color Transform (`scripts/cut-video.mjs --lut=<file.cube>`, Spec 005)**: supports `.cube` / `.3dl` LUTs via FFmpeg `lut3d` (tetrahedral interpolation) for Apple Log / S-Log3 / C-Log footage with cross-platform path escaping.
- **HyperFrames CLI Contract Guard (`tests/pipeline.test.mjs`)**: verifies required HyperFrames subcommands (`lint`, `check`, `snapshot`, `render`, `browser`) and exact SemVer pinning in `npm test`.
- **100% GitHub Community Health**: added `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, YAML Issue Forms, and PR template.

### Changed
- Pinned `hyperframes` to exact version `0.9.91` in `package.json` (matching `package-lock.json`) to prevent unintended pre-1.0 CLI drift.
- Updated `AGENTS.md` Phase 2 with capability-aware Ear-Listening Gate rules (audio-capable vs. text-only CLI agents).

---

## [v1.3.0] — 2026-12-04 — Anonymous Telemetry & Sanitized Diagnostics (Spec 003)

### Added
- **Zero-PII Anonymous Telemetry (`scripts/lib/telemetry.mjs`, `npm run telemetry`)**: tracks normalized command/error codes, OS, Node major, RAM bucket, and version across pipeline scripts with a `1.5 s` timeout, silent offline fallback, automatic CI opt-out, and instant disable via `npm run telemetry -- off`, `REELCRAFT_TELEMETRY=0`, or `DO_NOT_TRACK=1`.
- **Sanitized Issue Reporter (`npm run report-issue`, `scripts/report-issue.mjs`)**: generates a zero-PII diagnostic block (system, tool readiness, workspace state, last recorded error code) and a pre-filled GitHub Issue link.
- **Cloudflare D1 Ingestion & Summary API (`ReelCraft-site`)**: added `migrations/0001_telemetry.sql`, `POST /api/telemetry` (strict allowlist + `<= 2 KB` validation), and token-protected `GET /api/telemetry/summary` for funnel & top-error analysis.

---

## [v1.2.0] — 2026-12-03 — SDD Structure, Media Refactor & Guided Creator Onboarding

### Added
- **Spec-Driven Development (`specs/`)**: added `specs/README.md`, `specs/TEMPLATE.md`, retroactive baseline specs (`000-core-pipeline.md`, `001-ytdlp-and-updater.md`), and `002-guided-onboarding-brandkit-manual.md`.
- **Mandatory Guided Creator Onboarding (`AGENTS.md`, `SKILL.md`)**: AI agents now walk non-technical creators step-by-step (2–3 friendly questions per turn, zero jargon) instead of stopping after `npm run setup`.
- **Reusable Brand Kit (`npm run init-brand`, `templates/style-presets.json`)**: 5 built-in style presets (`editorial-clean`, `dark-tech`, `bold-creator`, `luxury-minimal`, `custom-brand`) plus `brand/profile.json` and folders for PDF brand manuals, logos/vectors, custom fonts, recurring music, and reusable B-roll, capturing HEX/Pantone colors, social links, reference links, pacing, caption preferences, "Never do" guardrails, CTA, and brand glossary.
- **Automatic Brand Glossary in Transcription**: `scripts/transcribe.mjs` automatically seeds Whisper/Groq's `--prompt` from `brand/profile.json` (`glossary`) when no explicit prompt is passed.
- **Project Scaffolder & 1-Page Quick Guide (`npm run init-project`, `npm run generate-guide`)**: creates friendly `input/<slug>/` starter files and generates a personalized 1-page `GUIA_RAPIDA.md` (ES) or `QUICK_GUIDE.md` (EN).
- **`[AGENT NEXT STEP]` Handoff Cues**: `npm run setup` and `npm run doctor` explicitly instruct AI agents to launch onboarding whenever `brand/profile.json` or `input/` projects are missing.

### Changed
- Extracted shared FFmpeg/FFprobe helpers into `scripts/lib/media.mjs` (`VOICE_CLEAN_FILTER`, `runOrExit`, `probeDuration`, `probeMedia`, `exportEarCheckChunks`, `buildContactSheet`), removing duplication across `clean-audio.mjs`, `cut-video.mjs`, `fetch-reference.mjs`, and `verify-render.mjs`.
- Sped up `scripts/doctor.mjs` (direct `node_modules/.bin/hyperframes` check) and isolated `scripts/transcribe.mjs` tests with `REELCRAFT_ROOT` (full suite passes 17/17 in ~17 s).

---

## [2026-12-03] — Managed `yt-dlp` & Agent Update System (`8c5d1e2`)

### Added
- **Repo-managed `yt-dlp` (`scripts/lib/ytdlp.mjs`)**: `npm run setup` now automatically downloads and verifies the official standalone `yt-dlp` binary into `.tools/yt-dlp` (Linux x64/arm64, macOS, Windows) with resolution priority `.tools/yt-dlp` → `.venv-vision` → system `PATH`, plus `--yt-dlp` flag and `.venv-vision` `pip` fallback.
- **Offline-safe update checker (`npm run check-update`, `scripts/lib/update.mjs`)**: fast `git ls-remote` check with 3 s timeout and 12-hour cache in `.cache/update-check.json`, integrated automatically into `npm run doctor`.
- **Safe repo & dependency updater (`npm run update`, `scripts/update.mjs`)**: protects dirty working trees (with optional `--stash`), fast-forwards via `git pull --ff-only`, syncs `npm`, HyperFrames browser, `yt-dlp`, and `.venv-vision`, and flags `agentsDocsChanged` when `AGENTS.md` or `.agents/skills/` change.
- **Agent update notification rule**: updated `AGENTS.md` and `.agents/skills/reelcraft/SKILL.md` so AI agents notify users when updates are available, ask before updating, and re-read `AGENTS.md` after updates.
- **Unit & integration tests**: added tests for `yt-dlp` asset/priority resolution, update cache TTL/SHA invalidation, and end-to-end git remote update flows.

### Changed
- `scripts/fetch-reference.mjs` and `.agents/skills/yt-dlp/scripts/*.py` now resolve the repo-managed `.tools/yt-dlp` binary automatically.
- `.devcontainer/devcontainer.json` installs repo-managed `yt-dlp` during Codespaces creation.

---

## [2026-11-25] — Badges, Brand Assets & Sponsorship (`36c1210`)

### Added
- Official SVG logo (`assets/logo.svg`) and links to `reelcraft.dev` in `README.md` and `docs/README.es.md`.
- GitHub Sponsors and Ko-fi funding configuration (`.github/FUNDING.yml`).
- Status, Google Colab, GitHub Codespaces, and sponsorship badges across English and Spanish READMEs.

---

## [2026-11-24] — OpenCV Vision CI & Hardened CLI Suite (`47dfda5`, `6fe7649`)

### Added
- Full unit and pipeline test suite (`tests/unit.test.mjs`, `tests/pipeline.test.mjs`) with synthetic FFmpeg audio/video fixtures.
- OpenCV YuNet face-tracking test coverage (`scripts/analyze-cuts.py`) in GitHub Actions CI (`.github/workflows/test.yml`).

### Fixed
- Hardened CLI argument parsing (`scripts/lib/cli.mjs`), stale frame/chunk cleanup, and empty/invalid segment validation across `transcribe.mjs`, `clean-audio.mjs`, `cut-video.mjs`, and `verify-render.mjs`.

---

## [2026-11-24] — Initial Release (`311f2d3`)

### Added
- Unified open-source AI-agent vertical video pipeline (`1080×1920`, `30 fps`, `-14 LUFS`) supporting **Talking-Head** and **Faceless** modes.
- Five-phase production contract (`AGENTS.md`, `CLAUDE.md`, `opencode.json`, `.agents/skills/`) compatible with Claude Code, Claude Cowork, Antigravity, Codex, and OpenCode.
- HyperFrames rendering workflow, FFmpeg forensic audio cutting + mandatory ear-listening MP3 gate, Whisper/Groq word-level transcription, OpenCV YuNet eye-line tracking, and post-render black-frame/loudness audit.
- Free cloud fallbacks: Groq Whisper API, Google Colab T4 GPU notebook (`cloud/reelcraft_colab.ipynb`), and GitHub Codespaces (`.devcontainer/`).
- Bundled royalty-free assets: 4 OFL fonts, 19 Pixabay SFX tracks, and `assets/models/yunet.onnx`.
