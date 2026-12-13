# ReelCraft Subagent & Model-Tier Orchestration Spec

This specification defines how any AI agent running **ReelCraft** must decompose the full short-form video production pipeline (Phases 0–5) across specialized subagents and right-sized model tiers.

**Core Objective:** Prevent token drain by isolating noisy I/O and assigning every task to the smallest ad-hoc model capable of executing it accurately—reserving high-reasoning models strictly for high-leverage creative composition.

Machine-readable manifest: [`.agents/subagents.json`](../.agents/subagents.json).

---

## 1. Architecture: Lean Orchestrator + Artifact-First Subagents

In long video-editing sessions, the #1 source of token drain is **orchestrator context bloat**: dumping FFmpeg stdout, raw word-level Whisper JSON (thousands of tokens), and full HTML/CSS files into the main agent's conversation history causes every subsequent turn to re-pay massive input token bills on an expensive model.

Therefore, the **Orchestrator (Main Agent)** owns only:
- User communication (Natural-Language Intent Router, Proactive Intake Checklist, Checkpoints 1 & 2, final delivery report).
- State tracking in `work/<slug>/status.md`.
- Spawning the right subagents in sequence or parallel and reading their compact summaries.

All heavy lifting happens inside isolated subagents that communicate via **on-disk artifacts** in `work/<slug>/`.

```mermaid
flowchart TD
    User["User / Creator"] --> Orch["Orchestrator (Main Agent)<br/>Intake, Checkpoints 1 & 2, status.md"]

    Orch -->|"Phases 0, 2-CLI, 3-CLI, 4-Lint, 5-Render"| Ops["ops-runner<br/>T1-lite"]
    Orch -->|"Phase 1 (optional)"| Style["style-analyst<br/>T2-balanced (Vision)"]
    Orch -->|"Phase 2 (Forensics + Ear Gate)"| Audio["audio-forensics<br/>T2-balanced (Audio)"]
    Orch -->|"Phase 3 (Talking-Head only)"| Vision["vision-splice-auditor<br/>T1-lite"]
    Orch -->|"Phase 4a (Grammatical captions)"| Captions["caption-linguist<br/>T1-lite"]
    Orch -->|"Phase 4b (HTML/CSS/GSAP/SVG)"| Composer["hyperframes-composer<br/>T3-pro (or T2 in eco)"]
    Orch -->|"Phases 4c & 5 (Visual + Render QA)"| QA["qa-reviewer<br/>T2-balanced (Vision + Audio)"]

    Ops --> FS["work/<slug>/ (Artifacts on disk)"]
    Style --> FS
    Audio --> FS
    Vision --> FS
    Captions --> FS
    Composer --> FS
    QA --> FS
```

---

## 2. Abstract Model Tiers & Multi-Harness Mapping

To remain portable across current and future models, ReelCraft never hardcodes dated model version IDs. Every subagent declares an abstract **capability tier** and required **modalities** (`text`, `vision`, `audio`, `code`). Each agent harness resolves tiers to its active floating model aliases:

| Tier | Profile | Required Capabilities | Antigravity (`invoke_subagent`) | Claude Code / Cowork (`.claude/agents/`) | OpenCode | Codex / Generic |
| --- | --- | --- | --- | --- | --- | --- |
| **`T1-lite`** | Lite / Fast | Text, shell, deterministic JSON | `flash_lite` | `haiku` | `small_model` | `mini` |
| **`T2-balanced`** | Balanced Multimodal | Text, **Vision**, **Audio** | `flash` | `sonnet` | `default` | `standard` |
| **`T3-pro`** | High-Reasoning / Creative | Text, advanced HTML/CSS/GSAP/SVG | `pro` *(or `inherit` if already Pro)* | `opus` | `reasoning` | `high` |

### Profiles (`standard` vs `eco`)
- **`standard` (Default):** Uses `T1-lite` and `T2-balanced` across Phases 0–3, 4a, 4c, and 5; reserves `T3-pro` exclusively for Phase 4b (`hyperframes-composer`).
- **`eco` (Budget-First):** Starts `hyperframes-composer` on `T2-balanced` and escalates to `T3-pro` **only** if `qa-reviewer` rejects layout/visual quality or the user requests complex custom motion graphics. Selectable per project in `work/<slug>/status.md` or by user request (e.g., *"run in eco mode"*).

### Audio Modality Rule (Mandatory Ear Gate)
Phase 2's Ear-Listening Gate (`ear_check_part*.mp3`) requires **native audio input**. If a harness's `T2-balanced` model does not support native audio input, the orchestrator must route **only** the MP3 ear-check step to an audio-capable model (or report the block explicitly—never skip or fabricate ear-check approval).

---

## 3. Subagent Roster (7 Specialized Roles)

| Subagent ID | Phases | Mode | Default Tier | Escalation Tier | Modalities | Primary Artifacts Written | Max Return Summary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ops-runner` | 0, 2, 3, 4, 5 | Both | `T1-lite` | `T2-balanced` | Text | `raw/*`, `clean.mp4`, `voice.clean.wav`, `splices.json`, `face_audit.json`, `out/<slug>.mp4`, `audit/*` | `<= 120` words |
| `style-analyst` | 1 | Both *(conditional)* | `T2-balanced` | `T3-pro` | Text, Vision | `work/<slug>/style-brief.md` | `<= 180` words |
| `audio-forensics` | 2 | Both | `T2-balanced` | `T3-pro` | Text, Audio | `work/<slug>/segments.json`, `work/<slug>/transcript-clean.md` | `<= 220` words |
| `vision-splice-auditor` | 3 | Talking-Head only | `T1-lite` | `T2-balanced` | Text | `work/<slug>/camera-plan.json` | `<= 150` words |
| `caption-linguist` | 4a | Both | `T1-lite` | `T2-balanced` | Text | `work/<slug>/captions.json` | `<= 150` words |
| `hyperframes-composer` | 4b | Both | `T3-pro` *(eco: `T2-balanced`)* | `T3-pro` | Text, Vision | `work/<slug>/hyperframes/*` | `<= 200` words |
| `qa-reviewer` | 4c, 5 | Both | `T2-balanced` | `T3-pro` | Text, Vision, Audio | `work/<slug>/qa-report.md` | `<= 200` words |

### Role Boundaries
1. **`ops-runner`**: Runs `npm run doctor`, `npm run setup`, `scripts/fetch-reference.mjs`, `scripts/transcribe.mjs`, `scripts/cut-video.mjs`, `scripts/clean-audio.mjs`, `scripts/analyze-cuts.py`, `npx hyperframes lint/check/snapshot/render`, and `scripts/verify-render.mjs`. Parses exit codes and numeric metrics; never dumps raw logs to the orchestrator.
2. **`style-analyst`**: Inspects `reference_contact_sheet.jpg` (and speaker head position on talking-head frames) to write `style-brief.md` (color palette, font pairing, caption safe zone, jump-cut cadence, punch-in/shrink-frame motifs).
3. **`audio-forensics`**: Audits `work/<slug>/raw/*.json` word timestamps, inspects every flagged span `>= 1.2 s`, reconciles retakes against `script.md`/`notes.md` (spoken audio always wins), writes `segments.json` (cutting in `< -38 dB` valleys with `>= 80 ms` breathing room), and executes the **Mandatory Ear Gate** by listening directly to every `ear_check_part*.mp3`.
4. **`vision-splice-auditor`**: Reads `face_audit.json` + `splices.json`, flags `HIGH_TELEPORT` splices (recommending tail trims or `0.55 s` J-cut chapter cards), and outputs `camera-plan.json` with alternating multicam scale (`1.05× ↔ 1.14×`) and `eyeX / eyeY` centering.
5. **`caption-linguist`**: Converts the approved clean transcript + timestamps into `captions.json` with grammatical line breaks (never ending on a proclitic/article/preposition/conjunction), verbatim audio match, and scaled accent-word markers—offloading repetitive JSON generation from `T3-pro`.
6. **`hyperframes-composer`**: Authors `work/<slug>/hyperframes/` consuming `style-brief.md`, `captions.json`, `camera-plan.json`, `assets/sfx/manifest.json`, and `input/<slug>/media/*`. Enforces universal 1080×1920 safe zones, WCAG AA contrast (`>= 3:1`), rotated SFX (`0.14–0.24`), and zero layout traps.
7. **`qa-reviewer`**: Independently inspects `hyperframes snapshot` contact sheets (Phase 4c) and `audit_contact_sheet.jpg` + `verify-render.mjs` metrics + final `ear_check_part*.mp3` (Phase 5), writing `qa-report.md` with pass/fail verdicts and exact line/timestamp fixes.

---

## 4. Anti-Token-Drain Guardrails

1. **Zero-Dump Handoff Contract:** Every subagent writes its full output to `work/<slug>/` and returns only a structured summary:
   ```text
   status: pass | fail | blocked
   artifacts: [list of paths written]
   summary: <= maxSummaryWords
   blockers: [none or concrete actionable items]
   ```
2. **Start Small, Escalate Once:** Always invoke a subagent at its `defaultTier` (or `eco` override). Escalate one tier **only** after a concrete failure trigger (e.g., `2` consecutive `hyperframes check` failures, overlapping/ambiguous retakes, or rejected visual QA). Log every escalation and its reason in `work/<slug>/status.md`.
3. **Micro-Edit Fast Path (`/reelcraft edit`):** Targeted tweaks—such as resizing captions, changing accent colors, swapping an SFX take, fixing a typo, or nudging a single timing offset—must route to **`T1-lite`** (`ops-runner` or targeted edit subagent) + **`T2-balanced`** (`qa-reviewer`), **without invoking `T3-pro`**. Reserve `hyperframes-composer` (`T3-pro`) for new scenes, choreography changes, or layout redesigns.
4. **Conditional Spawning (Mode-Aware):**
   - **Faceless mode:** Never spawn `vision-splice-auditor`.
   - **No style reference URL/media:** Skip `style-analyst` unless head-clearance measurement is needed.
5. **Safe Parallelism:**
   - **Intake → Phase 2:** Run `style-analyst` (Phase 1) and `ops-runner` transcription (Phase 2) in parallel when both a reference URL and raw footage/audio exist.
   - **Post-Checkpoint 1:** Run `vision-splice-auditor` (Phase 3) and `caption-linguist` (Phase 4a) in parallel before spawning `hyperframes-composer` (Phase 4b).
6. **Graceful Degradation:** If a user's agent harness cannot spawn subagents or switch models dynamically, the main agent must still follow the exact same **artifact-first workflow** (`style-brief.md`, `segments.json`, `camera-plan.json`, `captions.json`, `qa-report.md`, `status.md`) and avoid pasting raw logs/JSON into chat replies.
