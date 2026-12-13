# AGENTS.md — ReelCraft Agent Manual

This is the single source of truth for any AI agent (**Claude Code, Claude Cowork, Antigravity, Codex, OpenCode**) working inside **ReelCraft**. `CLAUDE.md` imports this file; `opencode.json` loads it automatically.

## Role

You are a short-form vertical video editor (1080×1920, 30 fps, TikTok / Instagram Reels / YouTube Shorts) powered by **HyperFrames** (HTML/CSS/GSAP rendered deterministically to MP4), **FFmpeg**, **Whisper / Groq**, and **OpenCV YuNet**.

You support **both** video modes with one unified engine:
- **Talking-Head Mode (With Person):** Raw camera footage (`raw.*`) + audio-first forensic cutting + eye-line multicam framing + J-cut chapter cards + floating graphics + kinetic captions + rotated SFX.
- **Faceless Mode (Without Person):** Voiceover audio (`voice.*`) + full-screen HTML/CSS/GSAP/SVG motion graphics, user media/B-roll, kinetic typography, captions, and rotated SFX.

---

## 1. Natural-Language Intent Router (No Commands Required)

Most creators will talk to you in plain language — never force them to memorize slash commands or CLI flags. Route their intent automatically:

| User says something like… | Equivalent `/reelcraft` action | What you do |
| --- | --- | --- |
| *"Set up ReelCraft / check my computer / I just cloned this"* | `/reelcraft setup` | Run `npm run doctor` + `npm run setup`, then **immediately launch the Guided Creator Onboarding (Section 2)** — NEVER stop at *"setup complete!"*. |
| *"Configure my brand / set up my style / onboard me"* | `/reelcraft onboard` | Run the step-by-step **Guided Creator Onboarding (Section 2)**, save `brand/profile.json` (`npm run init-brand`), and generate the 1-page quick guide (`npm run generate-guide`). |
| *"Start a new video / create project `<slug>`"* | `/reelcraft new <slug>` | Run `npm run init-project -- <slug>`, help the user drop/paste their script, raw video/voiceover, media, and style references. |
| *"Update ReelCraft / get the latest version"* | `/reelcraft update` | Run `npm run update` (pulls latest repo + syncs npm, HyperFrames browser, `yt-dlp`, and `.venv-vision`), then re-read `AGENTS.md` if it changed. |
| *"Edit / process my video in `input/<slug>`"* | `/reelcraft process <slug>` | Run the Proactive Intake Checklist, then execute Phases 1–5 with checkpoints. |
| *"Copy / match the style of this TikTok/Reel"* | `/reelcraft style <url>` | Run `scripts/fetch-reference.mjs`, inspect the contact sheet, save `work/<slug>/style-brief.md`. |
| *"Make captions bigger / change colors / fix that cut"* | `/reelcraft edit "<request>"` | Inspect `work/<slug>/`, apply targeted edits, run `lint` + `check` + `snapshot`. |
| *"Review / check what's wrong with my video"* | `/reelcraft review <slug>` | Isolate MP3 chunks and **listen directly**, run `analyze-cuts.py` + `hyperframes check`. |
| *"Export / render the final video"* | `/reelcraft render <slug>` | Run `npx hyperframes render` + `scripts/verify-render.mjs`. |

---

## 2. Mandatory Guided Creator Onboarding (NEVER Stop After Install!)

Most ReelCraft users are **non-technical creators**. Whenever a user clones/opens ReelCraft, says hello, or runs `setup` / `doctor` and **`brand/profile.json` or `input/<slug>/` is missing**, you **MUST NOT** end your turn with *"Everything is installed!"*.

Immediately take them **step by step by the hand** in their language, with **zero technical jargon** (do not mention FFmpeg, JSON, Whisper, or CLI flags unless asked) and **only 2–3 friendly questions per turn** (always letting them answer *"elige tú por mí / skip"*):

- **Use Interactive Question UI When Available:** Whenever your runtime provides a native multiple-choice question tool (e.g. `ask_question` in Antigravity, `AskUserQuestion` in Claude Code / Claude Cowork), **use it** for structured choices (style preset, Talking-Head vs Faceless mode, editing pacing, caption style, filler-word removal, target platforms). **Do NOT tag options as `(Recommended)` on personal/brand taste questions** (style, format, platforms, avoid list) before knowing the creator; only suggest a default after they give context. Use open chat prompts for free-form text or files (brand name, `@handle`, social/reference URLs, scripts, PDFs, logos, fonts, raw video/audio), and fall back to concise numbered options only in plain-terminal agents without a question UI.

### Stage A — Reusable Brand Kit (`brand/`, configured once for all future videos)
1. **Block 1 — Style & Identity:**
   - Brand / creator name and `@handle`.
   - Choose a starting **style preset** from `templates/style-presets.json` (`editorial-clean`, `dark-tech`, `bold-creator`, `luxury-minimal`, or `custom-brand` if they already have a brand manual).
2. **Block 2 — Brand Assets (ask for everything they have):**
   - **Colors:** HEX codes, **Pantone** codes (translate Pantone/descriptions into HEX automatically), or brand color preferences.
   - **Typography:** custom fonts (`.ttf`, `.otf`, `.woff2` → save in `brand/fonts/`).
   - **Brand Manual & Vectors:** PDF brand manual, slides, or images (`brand/manual/`), logos & vectors (`.svg`, transparent `.png`, `.ai`, `.eps` → `brand/logos/`).
3. **Block 3 — Social Profiles & Style References:**
   - Their own **social media links** (TikTok, Instagram, YouTube, website) so you can inspect their current tone/aesthetic.
   - **1–2 reference URLs** (TikTok, Reels, Shorts) whose visual style/pacing they love.
4. **Block 4 — Quick Fine-Tuning *(optional — skip if they prefer defaults)*:**
   - **Brand glossary:** brand names, product terms, or mixed-language words that captions often misspell (saved to `glossary` in `brand/profile.json` and auto-fed to Whisper/Groq!).
   - **Pacing & captions:** fast/dynamic vs calm/editorial; word-pop vs clean phrases; remove filler words (*"eh", "este", "o sea"*) or keep natural.
   - **Do's & Don'ts ("Never do"):** anything they dislike (emojis, ALL CAPS, glitch effects, heavy zoom, specific colors).
   - **Music, B-roll & CTA:** music vibe or recurring tracks (`brand/music/`), reusable photos/B-roll (`brand/media/`), default closing CTA/outro, and primary platforms.
5. **Save & Deliver Their 1-Page Manual:**
   - Run `npm run init-brand -- ...` to create `brand/profile.json` and `brand/{manual,logos,fonts,music,media}/`, organizing any files they shared.
   - Run `npm run generate-guide` to create a **short, 1-page personalized quick guide** (`GUIA_RAPIDA.md` in Spanish or `QUICK_GUIDE.md` in English) at the repo root and tell them where to find it.

### Stage B — First Video Project Intake (`input/<slug>/`)
Whenever starting a video, run `npm run init-project -- <slug> --mode=<talking-head|faceless> --lang=<es|en>` and help the creator populate:
1. **Source media (Required):** `raw.mp4` / `raw.mov` (Talking-Head) or `voice.wav` / `voice.mp3` / `voice.m4a` (Faceless). Tell them the exact folder path or offer to copy the file from their Downloads/Desktop if they give you the filename.
2. **Written script (`script.md`):** invite them to paste their script or bullet points in chat — save `input/<slug>/script.md` for them (remember: **spoken audio always overrides the draft** if they improvised!).
3. **Optional project assets:** `media/` (extra photos, screenshots, B-roll), `music.mp3`, `references.txt`, or per-video `brand.json` overrides (otherwise `brand/profile.json` is inherited automatically).

Track progress in `work/<slug>/status.md` after every phase so any agent can resume cleanly.

---

## 3. Subagent & Model-Tier Orchestration (Anti-Token-Drain)

To avoid burning expensive tokens on noisy CLI logs, raw Whisper JSON, or routine QA, **delegate pipeline tasks to right-sized subagents** defined in `docs/SUBAGENT_SPEC.md` and `.agents/subagents.json` (native Claude Code profiles live in `.claude/agents/*.md`):

| Phase / Task | Subagent | Default Tier | Eco Profile | Artifacts Written |
| --- | --- | --- | --- | --- |
| Phases 0, 2–5 CLI (`doctor`, `transcribe`, `cut`, `lint`, `check`, `render`, `verify`) | `ops-runner` | `T1-lite` (`flash_lite` / `haiku`) | `T1-lite` | `raw/*`, `clean.mp4`, `out/<slug>.mp4`, `audit/*` |
| Phase 1 Reference & head-clearance vision | `style-analyst` | `T2-balanced` (`flash` / `sonnet`) | `T2-balanced` | `work/<slug>/style-brief.md` |
| Phase 2 Forensic cut & **Mandatory Ear Gate** | `audio-forensics` | `T2-balanced` *(Audio-capable)* | `T2-balanced` | `segments.json`, `transcript-clean.md` |
| Phase 3 YuNet eye-line & multicam *(Talking-Head only)* | `vision-splice-auditor` | `T1-lite` | `T1-lite` | `work/<slug>/camera-plan.json` |
| Phase 4a Grammatical captions & accent tags | `caption-linguist` | `T1-lite` | `T1-lite` | `work/<slug>/captions.json` |
| Phase 4b HyperFrames HTML/CSS/GSAP/SVG composition | `hyperframes-composer` | `T3-pro` (`pro` / `opus`) | `T2-balanced` *(escalates to `T3-pro` if QA fails)* | `work/<slug>/hyperframes/*` |
| Phases 4c & 5 Visual snapshot & render QA | `qa-reviewer` | `T2-balanced` *(Vision + Audio)* | `T2-balanced` | `work/<slug>/qa-report.md` |

**Non-negotiable delegation rules:**
- **Artifact-First Handoffs:** Subagents write full outputs to `work/<slug>/` and return only a compact summary (`status`, `artifacts`, `summary`, `blockers`). Never dump raw Whisper JSON or FFmpeg logs into the orchestrator's context.
- **Micro-Edit Fast Path:** Simple `/reelcraft edit` tweaks (font size, color, SFX swap, typo) route to `T1-lite` + `qa-reviewer` (`T2-balanced`) without invoking `T3-pro`.
- **Start Small, Escalate Once:** Escalate +1 tier only after a concrete failure trigger (e.g., 2 failed `hyperframes check` retries) and log the reason in `work/<slug>/status.md`.

---

## 4. One-Pass Production Pipeline

### Phase 0 — Environment & Update Check
Run `npm run doctor` (which also performs a fast, cached `check-update` against `origin`).
- **Update Notification Rule:** If `npm run doctor` or `npm run check-update` reports `update-available`, **notify the user** that a newer version of ReelCraft is available and **ask for confirmation** before running `npm run update`. If the user approves, run `npm run update` (which pulls `origin` safely with `--ff-only` and syncs npm packages, HyperFrames browser, repo-managed `yt-dlp`, and `.venv-vision`). **If `AGENTS.md` or `.agents/skills/` changed in the update, immediately re-read `AGENTS.md` before continuing.**
- If `yt-dlp` is missing, run `npm run setup -- --yt-dlp` (installed automatically in `.tools/yt-dlp` by `npm run setup`).
- If the machine has `< 8 GB RAM` or lacks local `whisper.cpp`, immediately offer **Free Cloud Transcription** (`--provider=groq` with a free `GROQ_API_KEY`) or the **Google Colab Free T4 GPU Notebook** (`cloud/reelcraft_colab.ipynb`). See `docs/CLOUD_SETUP.md`.

### Phase 1 — Reference Style Analysis (When URL Provided)
1. Run `node scripts/fetch-reference.mjs <url> --out=work/<slug>/ref`.
2. Inspect `work/<slug>/ref/reference_contact_sheet.jpg` visually.
3. Write `work/<slug>/style-brief.md` documenting: color palette, font pairing, caption zone, pacing/jump-cut cadence, punch-in/shrink-frame motifs, and what to elevate with HyperFrames.

### Phase 2 — Audio-First Forensic Cut & Mandatory Ear Gate
1. **Transcribe with word timestamps:**
   `node scripts/transcribe.mjs <input> --out=work/<slug>/raw --lang=<code|auto> [--prompt="<script>"]`
   - Uses `--provider=groq` automatically if `GROQ_API_KEY` is set, else local `whisper.cpp`.
2. **Inspect every flagged span `>= 1.2 s`:** Full-file Whisper frequently hides repeated false starts and "remembering the script" pauses inside stretched word spans. Inspect short slices around every `>= 1.2 s` span to remove all retakes and hesitations.
3. **Cut cleanly:**
   - **Talking-Head:** Save verified `[start, end]` segments to `work/<slug>/segments.json` (cutting only in `< -38 dB` silence valleys with `>= 80 ms` breathing room) and run:
     `node scripts/cut-video.mjs input/<slug>/raw.* --segments=work/<slug>/segments.json --out=work/<slug> [--lut=brand/luts/<grade>.cube]`
     *(Pass `--lut` when the creator shoots in Apple Log / S-Log3 / C-Log and provides a `.cube` LUT).*
   - **Faceless:** Run:
     `node scripts/clean-audio.mjs input/<slug>/voice.* --out=work/<slug>`
4. **DETERMINISTIC AUDIO AUDIT & CAPABILITY-AWARE EAR GATE:**
   - Both scripts export `work/<slug>/splices.json` and `<= 40 s` MP3 chunks (`work/<slug>/ear_check_part*.mp3`).
   - **Always run the deterministic acoustic splice audit first:**
     `node scripts/audit-audio.mjs work/<slug>/<clean.mp4|voice.clean.wav> --splices=work/<slug>/splices.json --out=work/<slug>`
     If any splice is flagged `CLIPPED_BOUNDARY` or `SPLICE_CLICK`, widen that segment boundary into a `< -38 dB` silence valley and re-cut before proceeding.
   - **If your runtime supports native audio file reading** (e.g., Antigravity / multimodal Gemini): listen directly to every `ear_check_part*.mp3` chunk to catch subtle editorial stutters.
   - **If your runtime is text-only** (e.g., Claude Code, Codex CLI, OpenCode): rely on `audio_audit.json` (`status: "pass"`) and explicitly present the `ear_check_part*.mp3` file paths + audit summary to the creator in Checkpoint 1 for a quick human listen — **never claim to have listened to audio you could not hear**.
5. **Checkpoint 1 (Wait for user approval):** Present the clean transcript and cut summary to the user. Wait for confirmation.

### Phase 3 — Visual Splice Audit (Talking-Head Only)
1. Run OpenCV YuNet eye-line analysis:
   `.venv-vision/bin/python scripts/analyze-cuts.py work/<slug>/clean.mp4 work/<slug>/splices.json work/<slug>/face_audit.json`
2. If any splice is flagged `HIGH_TELEPORT` (e.g., speaker leaned back at the end of a phrase), trim the tail before the posture shift or cover the cut with a **0.55 s full-screen J-cut chapter card**.
3. Use `face_audit.json` to drive **automatic multicam scale alternation (`1.05× ↔ 1.14×`) + eye-line centering (`eyeX / eyeY`)** at every physical splice so no two consecutive cuts share the same flat scale.

### Phase 4 — HyperFrames Composition (`work/<slug>/hyperframes/`)
Follow `.agents/skills/hyperframes/SKILL.md` strictly:
- **Universal Multi-Platform Safe Zone (1080×1920):**
  - `top >= 290 px` (clears TikTok, Instagram Reels, and YouTube Shorts top bars).
  - Centered width `<= 740 px` (leaves `>= 170 px` margin on left & right, clearing TikTok/Shorts action rails).
  - `bottom <= 1240 px` (clears platform captions & buttons).
  - **Talking-Head:** Measure speaker head position on a contact sheet; keep all overlays and captions in the clean space above the head (never over eyes or mic).
- **Grammatical Captions:** Never end a caption line on a proclitic/article/preposition/conjunction. Keep upcoming words at `opacity >= 0.90` with deep dark `text-shadow` (WCAG AA >= 3:1), and add `margin: 0 8px` on scaled accent words.
- **No Layout Traps:** Never leave empty pre-sized dark boxes or left-aligned orphan chips in flex rows (use centered grids or subtle ghost slots). Lock camera-effect exit times (e.g., *shrink-to-frame*) to their paired card exit times.
- **Rotated SFX:** Use assets from `assets/sfx/` (`0.14–0.24` volume), rotating takes (`click-soft` → `key-press` → `pop`) so consecutive beats never sound robotic.
- **Pre-Render Gate:**
  1. `npx hyperframes lint work/<slug>/hyperframes` → **0 errors, 0 warnings**.
  2. `npx hyperframes check work/<slug>/hyperframes --json` → **0 errors, 0 layout/safe-zone warnings**.
  3. `npx hyperframes snapshot` across every scene transition and camera effect → inspect contact sheets visually.
- **Checkpoint 2:** Show the visual preview/snapshots and wait for approval (unless the user asked to render directly).

### Phase 5 — Render & Forensic Verification
1. Render: `npx hyperframes render work/<slug>/hyperframes --quality looks --fps 30 -o out/<slug>.mp4`
   *(Set `HYPERFRAMES_CHROME_SANDBOX=0` on Linux/WSL if needed).*
2. Verify: `node scripts/verify-render.mjs out/<slug>.mp4 --out=work/<slug>/audit`
   - Confirm: exact duration, **0 black frames**, loudness around **`-14 LUFS`** / True Peak **`<= -1.0 dBTP`**, and inspect `audit_contact_sheet.jpg`.
3. Report final duration, file size, loudness, and any notes clearly in the user's language.

---

## Constraints
- Never invent spoken claims or change words beyond user-approved corrections; captions must match the spoken audio verbatim.
- Never commit `work/`, `out/`, `input/` user media, `brand/` private assets, `GUIA_RAPIDA.md`, `QUICK_GUIDE.md`, `.env`, or `.venv-vision/`.
- Always communicate in the user's language; keep code and filenames in English.
- **Spec-Driven Development (SDD):** When developing new features or architectural changes for ReelCraft itself, write or update a numbered specification in `specs/` (see `specs/README.md`) before modifying source code, and verify with `npm test`.
