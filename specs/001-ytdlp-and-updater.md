# Spec 001: Repo-Managed `yt-dlp` & AI-Agent Update System (Retroactive)

- **Status:** Implemented
- **Created:** 2026-12-03
- **Updated:** 2026-12-03

## 1. Problem & Context
1. Style-reference downloading (`scripts/fetch-reference.mjs` and `.agents/skills/yt-dlp/`) previously relied on a manually installed system `yt-dlp`.
2. Creators returning to an existing local clone of ReelCraft ran AI agents against stale scripts, dependencies, and outdated `AGENTS.md` instructions.

## 2. Acceptance Criteria
- **AC-1 (Managed `yt-dlp` Resolution):** `scripts/lib/ytdlp.mjs` resolves `yt-dlp` in priority order `.tools/yt-dlp` → `.venv-vision/bin/yt-dlp` → system `PATH`.
- **AC-2 (Automatic Install/Update):** `npm run setup` (and `npm run setup -- --yt-dlp`) downloads the official standalone release binary into `.tools/yt-dlp` (with `.venv-vision` pip fallback), gitignored via `.tools/`.
- **AC-3 (Offline-Safe Update Check):** `npm run check-update` and `npm run doctor` check `origin/<branch>` via `git ls-remote` (3 s timeout, 12 h cache in `.cache/update-check.json`, invalidated on `HEAD` change) and never fail or block offline.
- **AC-4 (Safe Repo + Dependency Updater):** `npm run update` aborts if the working tree has uncommitted changes (unless `--stash`), fast-forwards via `git pull --ff-only`, syncs affected dependencies (`npm`, HyperFrames browser, `yt-dlp`, `.venv-vision`), and emits `agentsDocsChanged: true` when `AGENTS.md` or `.agents/skills/` change.
- **AC-5 (Agent Notification Rule):** `AGENTS.md` instructs AI agents to notify the user when `update-available` is detected, ask confirmation before running `npm run update`, and re-read `AGENTS.md` if it changed.

## 3. Contracts
- `scripts/lib/ytdlp.mjs`, `scripts/lib/update.mjs`, `scripts/check-update.mjs`, `scripts/update.mjs`.
- `.gitignore` excludes `.tools/` and `.cache/`.

## 4. Verification
- Unit tests in `tests/unit.test.mjs` (`ytdlp helpers`, `update helpers`).
- Integration test in `tests/pipeline.test.mjs` (`check-update.mjs & update.mjs`).
