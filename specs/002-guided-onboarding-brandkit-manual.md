# Spec 002: Guided Creator Onboarding, Reusable Brand Kit & Personalized Quick Guide

- **Status:** Implemented
- **Created:** 2026-12-03
- **Updated:** 2026-12-03

## 1. Problem & Context
Non-technical creators who clone or open ReelCraft in Claude Cowork, Antigravity, Claude Code, Codex, or OpenCode frequently receive a dead-end *"Setup complete!"* message from the AI agent. They do not know what folders to create, where to place their script, raw video/voiceover, brand manual, fonts, logos, or style references, and must be manually guided by a developer before ReelCraft produces high-quality videos.

## 2. Goals & Non-Goals
- **Goals:**
  - Make **step-by-step guided onboarding** a mandatory, non-negotiable behavior for any AI agent running ReelCraft.
  - Provide a **reusable workspace Brand Kit** (`brand/`, gitignored for privacy) configured once and inherited by all future projects (overridable per video in `input/<slug>/brand.json`).
  - Cover the complete creative intake: style presets, custom fonts, HEX & Pantone colors, PDF/image brand manuals, logos/vectors, social media links (own accounts + reference creators), brand glossary (for Whisper `--prompt`), editing pacing, caption style & filler-word preference, "Never do" guardrails, recurring music/media, default CTA/outro, and target platforms.
  - Scaffold projects cleanly (`npm run init-project -- <slug>`) with human-friendly starter files.
  - Generate a **short, 1-page personalized user manual** (`GUIA_RAPIDA.md` or `QUICK_GUIDE.md`) tailored to the user's language and Brand Kit.
  - Print explicit `[AGENT NEXT STEP]` handoff cues from `npm run setup` and `npm run doctor` whenever `brand/profile.json` or `input/` projects are missing.
- **Non-Goals:**
  - Building a web UI wizard inside ReelCraft; the conversation with the AI agent IS the wizard.

## 3. User Stories
- As a non-technical creator opening ReelCraft for the first time, I want the AI agent to walk me step by step (2–3 friendly questions at a time, zero technical jargon) to configure my brand and my first video, creating the files for me.
- As a creator or small brand with a PDF brand manual, Pantone/HEX palette, custom fonts, vectors, and social media profiles, I want to drop or paste them once into my reusable Brand Kit so every future video automatically matches my brand.
- As a returning creator, I want a short 1-page guide (`GUIA_RAPIDA.md` / `QUICK_GUIDE.md`) in my folder reminding me in plain words how to start my next video.

## 4. Acceptance Criteria (Given / When / Then)

### AC-1: Post-Setup & Doctor Agent Handoff Cue
- **Given** a fresh ReelCraft workspace with no `brand/profile.json` or no project folder in `input/`
- **When** `npm run setup` or `npm run doctor` finishes
- **Then** the output includes a clear `[AGENT NEXT STEP]` block instructing the AI agent not to stop and to launch the Guided Creator Onboarding immediately.

### AC-1b: Interactive Question UI Preference
- **Given** an AI agent running in a client that exposes a native multiple-choice question tool (e.g. `ask_question` in Antigravity, `AskUserQuestion` in Claude Code / Claude Cowork)
- **When** the agent asks structured selection questions during onboarding (style preset, Talking-Head vs Faceless mode, pacing, caption style, filler-word removal, target platforms)
- **Then** it uses the native interactive question UI instead of plain text, reserving open chat prompts for free-form inputs (brand name, handle, social/reference links, scripts, and file uploads) and falling back to short numbered choices only when no question UI tool exists.

### AC-2: Reusable Brand Kit Scaffolder (`npm run init-brand`)
- **Given** a creator's brand preferences (name, handle, preset, HEX/Pantone colors, fonts, tone, social links, reference URLs, glossary, pacing, caption style, avoid list, CTA, platforms)
- **When** `npm run init-brand` runs (with CLI flags or defaults)
- **Then** it creates `brand/profile.json` (valid JSON matching the schema), plus `brand/manual/`, `brand/logos/`, `brand/fonts/`, `brand/music/`, and `brand/media/` directories, without overwriting existing user assets unless `--force` is passed.

### AC-3: Built-in Style Presets (`templates/style-presets.json`)
- **Given** a creator without a formal brand manual
- **When** they choose one of the 5 built-in presets (`editorial-clean`, `dark-tech`, `bold-creator`, `luxury-minimal`, `custom-brand`)
- **Then** `init-brand` populates sensible default palette, typography pairing, pacing, and caption defaults from `templates/style-presets.json`, while allowing any field to be customized.

### AC-4: Project Scaffolder (`npm run init-project -- <slug>`)
- **Given** a project slug and optional mode (`talking-head` | `faceless`) and language (`es` | `en`)
- **When** `npm run init-project -- <slug>` runs
- **Then** it creates `input/<slug>/` with `README.txt` (human-friendly checklist), `script.md`, `references.txt`, and `media/.gitkeep`, referencing `brand/profile.json` if present.

### AC-5: Short Personalized Quick Guide (`npm run generate-guide`)
- **Given** a configured `brand/profile.json` (or default workspace)
- **When** `npm run generate-guide` runs
- **Then** it writes a concise 1-page `GUIA_RAPIDA.md` (Spanish) or `QUICK_GUIDE.md` (English) at the repository root summarizing the user's Brand Kit, the 3 simple steps to produce the next video, what files they can drop, and plain-language example prompts.

### AC-6: Automatic Brand Glossary Feeding Transcription
- **Given** `brand/profile.json` contains a non-empty `glossary` array
- **When** `scripts/transcribe.mjs` runs without an explicit `--prompt`
- **Then** it automatically seeds Whisper/Groq's prompt with the brand glossary terms to prevent misspelled brand/product names in captions.

### AC-7: Privacy & Git Hygiene
- **Given** user brand manuals, commercial fonts, logos, `brand/profile.json`, and generated `GUIA_RAPIDA.md` / `QUICK_GUIDE.md`
- **When** `git status` is checked
- **Then** `.gitignore` excludes `brand/`, `GUIA_RAPIDA.md`, and `QUICK_GUIDE.md` so private creator assets are never committed.

## 5. Contracts & Files
- **[NEW]** `templates/style-presets.json`
- **[NEW]** `scripts/lib/onboarding.mjs`
- **[NEW]** `scripts/init-brand.mjs` (`npm run init-brand`)
- **[NEW]** `scripts/init-project.mjs` (`npm run init-project`)
- **[NEW]** `scripts/generate-guide.mjs` (`npm run generate-guide`)
- **[MODIFY]** `scripts/setup.mjs`, `scripts/doctor.mjs`, `scripts/transcribe.mjs`, `package.json`, `.gitignore`, `AGENTS.md`, `.agents/skills/reelcraft/SKILL.md`, `README.md`, `docs/README.es.md`.

## 6. Verification Plan
- Unit tests in `tests/unit.test.mjs`: preset loading, brand profile creation, glossary prompt helper, and quick-guide generation (EN & ES).
- Integration tests in `tests/pipeline.test.mjs`: `init-brand.mjs`, `init-project.mjs`, `generate-guide.mjs`, and `[AGENT NEXT STEP]` detection in `doctor.mjs` on an isolated temporary root.
