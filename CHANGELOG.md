# Changelog

All notable changes to **ReelCraft** are documented in this file.
Browse the interactive, searchable version at [reelcraft.dev/changelog](https://reelcraft.dev/changelog) (also available as JSON at [`/changelog.json`](https://reelcraft.dev/changelog.json) and Markdown at [`/changelog.md`](https://reelcraft.dev/changelog.md)).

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
