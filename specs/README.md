# ReelCraft Specifications (SDD — Spec-Driven Development)

ReelCraft follows **Spec-Driven Development (SDD)**: every architectural change or new feature starts as a numbered specification in `specs/` before writing implementation code.

## Workflow
1. **Spec (`specs/NNN-<slug>.md`):** Define the problem, user stories, acceptance criteria (*Given / When / Then*), file/CLI contracts, edge cases, and verification plan using [`TEMPLATE.md`](TEMPLATE.md).
2. **Review:** Align on open questions and design trade-offs before modifying source files.
3. **Implement:** Build strictly against the spec's contracts, keeping shared logic modular under `scripts/lib/`.
4. **Verify:** Add automated tests (`tests/unit.test.mjs` / `tests/pipeline.test.mjs`) covering every acceptance criterion and run `npm test`.
5. **Document:** Update `AGENTS.md`, `CHANGELOG.md`, and user-facing docs when contracts change.

## Specification Index

| ID | Spec | Status | Summary |
| --- | --- | --- | --- |
| `000` | [000-core-pipeline.md](000-core-pipeline.md) | Implemented (Retroactive) | Unified Talking-Head & Faceless vertical video pipeline, 5-phase contract, quality gates, and `scripts/lib/media.mjs`. |
| `001` | [001-ytdlp-and-updater.md](001-ytdlp-and-updater.md) | Implemented (Retroactive) | Repo-managed `yt-dlp` binary (`.tools/yt-dlp`) and offline-safe repo/dependency update checker & updater for AI agents. |
| `002` | [002-guided-onboarding-brandkit-manual.md](002-guided-onboarding-brandkit-manual.md) | Implemented | Step-by-step guided onboarding for non-technical creators, reusable `brand/` kit (presets, fonts, HEX/Pantone, PDF manuals, vectors, social links, glossary, do's & don'ts), project scaffolder, and personalized 1-page quick guide. |
| `003` | [003-anonymous-telemetry-and-diagnostics.md](003-anonymous-telemetry-and-diagnostics.md) | Implemented | Privacy-first anonymous usage/error telemetry (`POST reelcraft.dev/api/telemetry`), onboarding funnel metrics, and sanitized `report-issue` diagnostics. |
| `004` | [004-deterministic-audio-gate.md](004-deterministic-audio-gate.md) | Implemented | Deterministic FFmpeg acoustic splice auditor (`audit-audio.mjs`) + capability-aware Ear-Listening Gate for text-only CLI agents (Claude Code, Codex, OpenCode). |
| `005` | [005-stack-stability-and-lut-support.md](005-stack-stability-and-lut-support.md) | Implemented | Exact HyperFrames version pinning, CLI contract guard in CI, optional `.cube` 3D LUT support in `cut-video.mjs`, and explicit Talking-Head scope docs. |
| `006` | [SUBAGENT_SPEC.md](../docs/SUBAGENT_SPEC.md) | Implemented | Universal subagent & model-tier orchestration (`T1-lite`, `T2-balanced`, `T3-pro`), `.agents/subagents.json`, `.claude/agents/*.md`, `standard`/`eco` profiles, and anti-token-drain guardrails. |
