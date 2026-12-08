<p align="left">
  <img src="assets/logo.svg" alt="ReelCraft Logo" width="56" height="56">
</p>

# ReelCraft

[![Tests](https://github.com/dvlprlat/ReelCraft/actions/workflows/test.yml/badge.svg)](https://github.com/dvlprlat/ReelCraft/actions/workflows/test.yml)
[![Website](https://img.shields.io/badge/web-reelcraft.dev-ff4d2e)](https://reelcraft.dev)
[![License: MIT](https://img.shields.io/github/license/dvlprlat/ReelCraft)](LICENSE)
[![Node.js >= 22](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](package.json)
[![GitHub Stars](https://img.shields.io/github/stars/dvlprlat/ReelCraft?style=flat)](https://github.com/dvlprlat/ReelCraft/stargazers)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/dvlprlat/ReelCraft/blob/main/cloud/reelcraft_colab.ipynb)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/dvlprlat/ReelCraft)
[![Sponsor on GitHub](https://img.shields.io/github/sponsors/dvlprlat?label=Sponsor&logo=githubsponsors&color=ea4aaa)](https://github.com/sponsors/dvlprlat)
[![Support on Ko-fi](https://img.shields.io/badge/Ko--fi-Support-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/dvlprlat)

**Open-source, AI-agent-ready pipeline for turning raw footage or voiceovers into polished vertical videos for TikTok, Instagram Reels, and YouTube Shorts — using plain language.**

*[Visit reelcraft.dev →](https://reelcraft.dev) · [Leer guía en español →](docs/README.es.md)*

ReelCraft combines **HyperFrames** (HTML/CSS/GSAP video rendering), **FFmpeg**, **Whisper / Groq** (word-level transcription), and **OpenCV YuNet** (eye-line tracking & jump-cut masking) behind a universal agent workflow (**Claude Code, Claude Cowork, Antigravity, Codex, OpenCode**).

No React/TypeScript boilerplate. No rigid templates. Works for **both** **Talking-Head** (on-camera) and **Faceless** (voiceover + motion graphics / B-roll) videos in **any language** — optimized for high-volume Rec.709 / iPhone / LUT-converted production (with optional `--lut=<file.cube>` for Apple Log / S-Log3 / C-Log footage; for bespoke cinema grading, use ReelCraft post-grade or as an assembly engine).

---

## Quickstart (For Non-Technical Creators)

You don't need to memorize commands — just tell your AI agent:

> *"Clone `reelcraft`, run setup, and help me edit my video."*

1. **Drop your files** into `input/<project-name>/` (see folder guide below).
2. **Tell your agent what you want**, for example:
   - *"Process `my-video` using this TikTok as a style reference: `https://...`"*
   - *"Make the captions slightly larger and warmer, and remove the pause at 0:24."*
   - *"Review my video for stutters or awkward cuts and re-render."*
3. Your rendered video lands in `out/<project-name>.mp4` (`1080×1920`, `30 fps`, `-14 LUFS`).

*(Power users can also invoke `/reelcraft setup`, `/reelcraft process <slug>`, `/reelcraft edit "..."`, `/reelcraft review <slug>`, `/reelcraft style <url>`, and `/reelcraft render <slug>` directly).*

---

## What to Put in `input/<project-name>/`

| File / Folder | Required? | Purpose |
| --- | --- | --- |
| `raw.mp4` or `raw.mov` | Required *(Talking-Head)* | Unedited vertical or horizontal camera recording. |
| `voice.wav` / `voice.mp3` / `voice.m4a` | Required *(Faceless)* | Voiceover recording for faceless motion-graphics videos. |
| `script.md` or `notes.md` | Optional | Written script or key points (improves transcription accuracy and retake removal). |
| `media/` | Optional | Extra photos, product screenshots, logos, or B-roll clips. |
| `music.mp3` or `music.wav` | Optional | Background music track (automatically ducked under voice). |
| `brand.json` | Optional | Preferred colors, handle, or typography notes. |

You can also simply paste **1–2 reference URLs** (TikTok, Instagram Reels, YouTube Shorts) in chat — your agent will download and analyze their visual style automatically.

---

## Minimum Requirements & Free Cloud Alternatives

| Component | Local Minimum | Recommended | Free Cloud Alternative |
| --- | --- | --- | --- |
| **Node.js** | 22+ | 22 / 24 LTS | GitHub Codespaces (`.devcontainer/`) |
| **FFmpeg** | 6.0+ (`loudnorm`, `blackdetect`, `ebur128`) | 7.0+ | Included in Colab & Codespaces |
| **RAM** | 4 GB *(with Groq API)* | 8–16 GB *(for local Whisper)* | **Groq Whisper API** (free tier, 0 local RAM) |
| **Transcription** | Local `whisper.cpp` (`large-v3-turbo`) | Local or Groq | **Groq Whisper API** (`--provider=groq`) |
| **Face Tracking** | Python 3.10+ (`opencv-python-headless`) | Optional (Talking-Head) | Included in `cloud/reelcraft_colab.ipynb` |
| **Rendering** | Chrome Headless (`hyperframes browser ensure`) | GPU or multi-core CPU | **Google Colab Free T4 GPU** (`cloud/reelcraft_colab.ipynb`) |

Run `npm run doctor` at any time — it checks your hardware and automatically tells you whether to run locally or enable the free cloud fallback. See **[docs/CLOUD_SETUP.md](docs/CLOUD_SETUP.md)** for 2-minute setup instructions.

---

## Manual CLI Reference (Step-by-Step)

```bash
npm install
npm run doctor                                                      # Check hardware, tools, updates & onboarding
npm run setup                                                       # Install browser + managed yt-dlp (+ --full for OpenCV)
npm run init-brand -- --name="My Brand" --preset=editorial-clean    # Create reusable brand/ kit (colors, fonts, PDF manual, logos)
npm run generate-guide                                              # Generate 1-page QUICK_GUIDE.md / GUIA_RAPIDA.md
npm run init-project -- demo --mode=talking-head                    # Scaffold input/demo/ with friendly starter files
npm run update                                                      # Pull latest ReelCraft & sync dependencies
node scripts/fetch-reference.mjs "<url>" --out=work/demo/ref        # Analyze a style reference
node scripts/transcribe.mjs input/demo/raw.mp4 --out=work/demo/raw  # Transcribe (Groq or local Whisper)
node scripts/cut-video.mjs input/demo/raw.mp4 --segments=work/demo/segments.json --out=work/demo [--lut=brand/luts/rec709.cube]
node scripts/audit-audio.mjs work/demo/clean.mp4 --splices=work/demo/splices.json --out=work/demo  # Deterministic splice audit
.venv-vision/bin/python scripts/analyze-cuts.py work/demo/clean.mp4 work/demo/splices.json work/demo/face_audit.json
npx hyperframes check work/demo/hyperframes --json                  # Safe-zone & contrast audit
npx hyperframes render work/demo/hyperframes --quality looks -o out/demo.mp4
node scripts/verify-render.mjs out/demo.mp4                         # Final technical audit
```

---

## Bundled Open-Source Assets

- **Fonts (`assets/fonts/`):** Manrope, Playfair Display Italic, Montserrat Black, Anybody (SIL Open Font License).
- **SFX (`assets/sfx/`):** 19 royalty-free transition & accent sounds (Pixabay Content License — see `assets/sfx/CREDITS.md`).
- **Vision Model (`assets/models/yunet.onnx`):** OpenCV Zoo YuNet face & eye-landmark model (MIT).

## Anonymous Telemetry & Privacy

ReelCraft collects strictly **anonymous, zero-PII** command/error metrics (normalized event & error codes, OS, Node major, RAM bucket, and version) to spot common installation or pipeline issues. **No file paths, scripts, brand assets, or user content are ever sent.**

- Disable anytime: `npm run telemetry -- off`, or set `REELCRAFT_TELEMETRY=0` / `DO_NOT_TRACK=1` (automatically disabled in `CI`).
- Need help with an error? Run `npm run report-issue` to print a sanitized diagnostic summary and a pre-filled GitHub Issue link.

## License

MIT — see [LICENSE](LICENSE).
