# Spec 005: HyperFrames Contract Pinning & Optional Camera LUT Support

- **Status:** Implemented
- **Created:** 2026-12-08
- **Updated:** 2026-12-08

## 1. Problem & Context
Two practical risks arise when adopting ReelCraft in recurring creator production:
1. **Pre-1.0 Dependency Drift:** HyperFrames is currently in active pre-`1.0` development (`0.9.x`). Using a caret range (`"hyperframes": "^0.9.53"`) in `package.json` allows unintended minor/patch drift on fresh installs without a lockfile, which could break CLI flags (`lint`, `check --json`, `snapshot`, `render --quality`) or agent contracts.
2. **Flat / Log Camera Footage (Talking-Head):** Creators shooting with dedicated cameras (Sony S-Log3, Canon C-Log, Apple Log) get washed-out footage unless a conversion LUT is applied before assembly. While ReelCraft is intentionally **not** a full color-grading NLE like DaVinci Resolve, supporting an optional `.cube` 3D LUT in `cut-video.mjs` (and `brand/`) removes friction for camera-based creators while keeping the pipeline simple and deterministic.

## 2. Goals & Non-Goals
- **Goals:**
  - Pin `hyperframes` to an exact version in `package.json` (no `^` or `~` while `< 1.0.0`).
  - Add an automated **HyperFrames CLI Contract Check** in `tests/pipeline.test.mjs` verifying that every subcommand/flag relied upon by `AGENTS.md` exists and responds cleanly to `--help`.
  - Add optional `--lut=<path.cube>` support to `scripts/cut-video.mjs` using FFmpeg's `lut3d` filter (with tetrahedral interpolation), plus optional `color.lut` configuration in `brand/profile.json`.
  - Clearly document ReelCraft's creative scope in `README.md` and `docs/README.es.md` (Rec.709 / iPhone / LUT-ready fast production vs. cinema NLE workflows).
- **Non-Goals:**
  - Building interactive color wheels, node-based grading, or multi-track DAW audio mixing.
  - Auto-detecting camera Log profiles from proprietary metadata (creators supply their own `.cube` file explicitly).

## 3. User Stories
- As a **maintainer or agency deploying ReelCraft**, I want `hyperframes` strictly pinned and contract-tested in CI so that upstream pre-`1.0` changes never silently break creator pipelines.
- As a **Talking-Head creator shooting in Apple Log or S-Log3**, I want to drop my conversion `.cube` LUT into `brand/luts/` (or pass `--lut=...`) so that `clean.mp4` is automatically color-converted during Phase 2 without opening a separate NLE.

## 4. Acceptance Criteria (Given / When / Then)

### AC-1: Exact HyperFrames Version Pinning
- **Given** `package.json`
- **When** `npm test` runs the repo integrity suite
- **Then** it asserts that `dependencies.hyperframes` uses an exact SemVer pin (e.g., `"0.9.53"`, no `^`, `~`, or `*` prefix while major version is `0`).

### AC-2: HyperFrames CLI Contract Guard
- **Given** the installed `hyperframes` binary in `node_modules/.bin/hyperframes`
- **When** `tests/pipeline.test.mjs` runs
- **Then** it verifies that `hyperframes --version` succeeds and that required subcommands (`lint`, `check`, `snapshot`, `render`, `browser`) are present in CLI help output without error.

### AC-3: Optional 3D LUT Application in `cut-video.mjs`
- **Given** a valid `.cube` LUT file passed via `--lut=<path.cube>`
- **When** `node scripts/cut-video.mjs <raw.mp4> --segments=<segments.json> --out=<dir> --lut=<path.cube>` runs
- **Then** FFmpeg applies `lut3d=file='<escaped-path>':interp=tetrahedral` before scaling/encoding `clean.mp4`, exits `0`, and produces valid `1080×1920` `yuv420p` output.

### AC-4: Invalid or Missing LUT Handling
- **Given** a non-existent `--lut` path or a file without a `.cube` / `.3dl` extension
- **When** `scripts/cut-video.mjs` runs
- **Then** it fails fast before invoking FFmpeg with exit code `1` and a clear error message.

### AC-5: Brand Kit LUT Integration (Optional)
- **Given** `brand/profile.json` contains an optional `"lut": "brand/luts/slog3-to-rec709.cube"` field
- **When** `init-brand.mjs` runs or an agent runs `cut-video.mjs`
- **Then** the LUT path is preserved cleanly in `brand/profile.json`, `brand/luts/` stays gitignored (covered by `brand/`), and `cut-video.mjs` applies it when explicitly passed via `--lut`.

## 5. Contracts & Architecture

### Files Created / Modified
- `[MODIFY]` `package.json` — pin `"hyperframes": "0.9.53"` (exact version).
- `[MODIFY]` `scripts/cut-video.mjs` — support optional `--lut=<file.cube>` flag and safe FFmpeg filter path escaping.
- `[MODIFY]` `scripts/lib/media.mjs` — export `escapeFfmpegFilterPath(filePath)` and `validateLutFile(filePath)` helpers.
- `[MODIFY]` `tests/unit.test.mjs` — test exact `hyperframes` SemVer pin + `escapeFfmpegFilterPath` / `validateLutFile`.
- `[MODIFY]` `tests/pipeline.test.mjs` — test HyperFrames CLI contract + `cut-video.mjs --lut=<synthetic.cube>` integration test.
- `[MODIFY]` `README.md`, `docs/README.es.md`, `AGENTS.md` — document `--lut`, exact pinning policy, and Talking-Head color-grading scope.

### CLI Interface
```bash
node scripts/cut-video.mjs input/demo/raw.mp4 \
  --segments=work/demo/segments.json \
  --out=work/demo \
  --lut=brand/luts/rec709.cube
```

### FFmpeg Filter Chain Order
When `--lut` is provided:
```text
[0:v]trim=start=...:end=...,setpts=PTS-STARTPTS,lut3d=file='<escaped>':interp=tetrahedral,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p[v0]
```

## 6. Edge Cases & Constraints
- **Path escaping on Windows & spaces in paths:** FFmpeg's `lut3d=file=...` requires escaping `\`, `:`, `'`, and `,`. Handle via a dedicated unit-tested `escapeFfmpegFilterPath` helper.
- **No silent degradation:** If `--lut` is passed and cannot be read, exit `1` rather than silently skipping the LUT.
- **Privacy:** User `.cube` LUTs live under `brand/` or `input/` (already gitignored).

## 7. Verification Plan
- **Unit tests (`tests/unit.test.mjs`):**
  - Exact SemVer pin assertion for `hyperframes` in `package.json`.
  - `escapeFfmpegFilterPath` with spaces, Windows drive letters (`C:\path\my lut.cube`), and quotes.
  - `validateLutFile` rejecting missing files and unsupported extensions.
- **Integration tests (`tests/pipeline.test.mjs`):**
  - HyperFrames CLI contract test (`--version` + subcommands `lint`, `check`, `snapshot`, `render`, `browser`).
  - Generate a minimal valid 2×2×2 identity `.cube` file in a temp dir, run `cut-video.mjs --lut=...`, verify exit `0` and valid `clean.mp4` output.
