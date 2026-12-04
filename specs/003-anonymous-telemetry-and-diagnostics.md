# Spec 003: Anonymous Telemetry, Error Diagnostics & Funnel Metrics

- **Status:** Draft (Pending Review)
- **Created:** 2026-12-03
- **Updated:** 2026-12-03

## 1. Problem & Context
ReelCraft is used primarily by non-technical creators across macOS, Windows, and Linux via multiple AI agents (Claude Code, Claude Cowork, Antigravity, Codex, OpenCode). Today, maintainers have no visibility into where users get stuck (e.g., missing FFmpeg, `yt-dlp` download failures, `HYPERFRAMES_CHROME_SANDBOX`, low RAM without Groq, or onboarding drop-offs) unless a user manually opens a GitHub issue.

## 2. Goals & Non-Goals
- **Goals:**
  - Collect strictly **anonymous, privacy-first technical telemetry** to detect top installation/pipeline errors and onboarding funnel drop-offs.
  - Reuse existing free infrastructure on **`reelcraft.dev` (Cloudflare Workers)** via `POST https://reelcraft.dev/api/telemetry` backed by **Cloudflare D1** or **Workers Analytics Engine**.
  - Guarantee **zero PII**: never send file paths, scripts, brand data, URLs, IP addresses, or raw stderr strings.
  - Guarantee **zero UX impact**: fire-and-forget (`<= 1500 ms` timeout), silent failure offline, respects `DO_NOT_TRACK=1` and `REELCRAFT_TELEMETRY=0`.
  - Provide an optional sanitized diagnostic reporter (`npm run report-issue`) so users/agents can share safe troubleshooting info on failure.
- **Non-Goals:**
  - User profiling, cross-site tracking, advertising analytics, or collecting any user media/text content.

## 3. Open Design Decisions (To Confirm Before Implementation)
1. **Consent Model:**
   - **Option A — Opt-in:** asked once during Guided Onboarding (*"Can ReelCraft send anonymous error reports to help improve the tool?"*).
   - **Option B — Transparent Opt-out:** enabled by default with clear notice on first `setup`/`doctor` and instant disable via `REELCRAFT_TELEMETRY=0`, `DO_NOT_TRACK=1`, or `npm run telemetry -- off`.
2. **Cloudflare Storage Backend (`ReelCraft-site`):**
   - **Cloudflare D1** (SQLite serverless, 100k writes/day free, easy SQL queries for top errors & funnel) vs **Workers Analytics Engine**.

## 4. Proposed Event Schema (Zero PII)
```json
{
  "schema": 1,
  "installId": "random-uuid-v4-stored-in-.cache/telemetry-id",
  "event": "doctor | setup | init-brand | init-project | transcribe | cut-video | clean-audio | verify-render | update",
  "status": "ok | error",
  "errorCode": "missing_ffmpeg | ytdlp_download_failed | whisper_missing | chrome_sandbox | black_frames | dirty_git_tree | null",
  "durationMs": 1420,
  "env": {
    "os": "linux | darwin | win32",
    "arch": "x64 | arm64",
    "nodeMajor": 22,
    "ramBucket": "<8gb | 8-16gb | 16gb+",
    "provider": "groq | local | none",
    "reelcraftVersion": "1.2.0"
  }
}
```

## 5. Acceptance Criteria (Draft — Given / When / Then)

### AC-1: Strict Privacy & Opt-Out
- **Given** `REELCRAFT_TELEMETRY=0` or `DO_NOT_TRACK=1` (or user opted out)
- **When** any ReelCraft script runs
- **Then** zero network requests are made to the telemetry endpoint.

### AC-2: Non-Blocking & Offline-Safe
- **Given** no internet connection or a slow/unreachable endpoint
- **When** a script finishes and emits a telemetry event
- **Then** the request times out within `1500 ms`, never prints an error to stderr, and never alters the script's exit code.

### AC-3: Normalized Error Codes Only
- **Given** a script fails (e.g. missing FFmpeg, pure silent audio, black frames detected)
- **When** telemetry is recorded
- **Then** only a whitelisted `errorCode` enum is sent — never raw file paths, user arguments, or unredacted stderr text.

### AC-4: Cloudflare Ingestion & Admin Query (`ReelCraft-site`)
- **Given** a valid JSON payload posted to `POST https://reelcraft.dev/api/telemetry`
- **When** the Worker validates the schema (strict allowlist + size limit `<= 2 KB` + rate limit)
- **Then** it stores the event in D1 / Analytics Engine and returns `204 No Content`, and a token-protected summary endpoint returns top errors by OS/version and funnel conversion counts.

## 6. Proposed Files & Contracts
- **`ReelCraft`:**
  - `[NEW]` `scripts/lib/telemetry.mjs` (`trackEvent`, `isTelemetryEnabled`, `getInstallId`, `getRamBucket`)
  - `[NEW]` `scripts/report-issue.mjs` (`npm run report-issue` — sanitized environment & last-error diagnostic summary)
  - `[MODIFY]` `scripts/doctor.mjs`, `scripts/setup.mjs`, `scripts/init-brand.mjs`, `scripts/init-project.mjs`, `scripts/transcribe.mjs`, `scripts/cut-video.mjs`, `scripts/clean-audio.mjs`, `scripts/verify-render.mjs`, `scripts/update.mjs`
  - `[MODIFY]` `README.md`, `docs/README.es.md`, `AGENTS.md` (clear telemetry disclosure & opt-out instructions)
- **`ReelCraft-site`:**
  - `[NEW]` `POST /api/telemetry` + token-protected `GET /api/telemetry/summary`
  - `[MODIFY]` `wrangler.jsonc` (D1 or Analytics Engine binding)

## 7. Verification Plan
- Unit tests verifying payload sanitization (no paths/PII), opt-out (`DO_NOT_TRACK=1`, `REELCRAFT_TELEMETRY=0`), and silent offline timeout.
- Endpoint tests in `ReelCraft-site` verifying schema validation, oversized payload rejection (`400`), and auth on summary endpoint (`401`).
