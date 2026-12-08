# Contributing to ReelCraft

Thank you for your interest in contributing to **ReelCraft**! Whether you are fixing a bug, improving documentation, adding a style preset, or building a new pipeline capability, your help is welcome.

Please read our [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

---

## Ways to Contribute

- **Report bugs:** Run `npm run report-issue` to generate a sanitized, zero-PII diagnostic report and open a [Bug Report](https://github.com/dvlprlat/ReelCraft/issues/new?template=bug_report.yml).
- **Suggest features or presets:** Open a [Feature Request](https://github.com/dvlprlat/ReelCraft/issues/new?template=feature_request.yml) explaining the creator workflow you want to improve.
- **Improve docs & guides:** Typos, clearer onboarding instructions, and translations (`docs/`) are always appreciated.
- **Submit code:** Follow the Spec-Driven Development workflow below.

---

## Development Setup

### Prerequisites

- **Node.js** `>= 22.0.0`
- **FFmpeg** `>= 6.0` *(required for pipeline integration tests)*
- **Git**

### Local Setup

```bash
git clone https://github.com/dvlprlat/ReelCraft.git
cd ReelCraft
npm install
npm run doctor
npm test
```

> Note: Telemetry is automatically disabled in CI. Locally, you can opt out anytime with `npm run telemetry -- off` or `REELCRAFT_TELEMETRY=0`.

---

## Spec-Driven Development (SDD)

ReelCraft follows **Spec-Driven Development** (see [`specs/README.md`](specs/README.md)).

- **Small bug fixes, typos, or doc tweaks:** You can open a Pull Request directly.
- **New features or architectural changes:**
  1. Create a numbered specification in `specs/NNN-<slug>.md` using [`specs/TEMPLATE.md`](specs/TEMPLATE.md).
  2. Define the problem, acceptance criteria (*Given / When / Then*), CLI/file contracts, and edge cases.
  3. Implement cleanly against the spec, keeping shared helpers modular under `scripts/lib/`.
  4. Add or update automated tests under `tests/` and verify with `npm test`.
  5. Update `AGENTS.md`, `CHANGELOG.md`, and user-facing docs when contracts change.

---

## Coding & Repository Guidelines

- **Module format:** Pure ES Modules (`.mjs`) with zero unnecessary dependencies.
- **Language:** Keep code, filenames, comments, and commit messages in English.
- **Commit style:** Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`).
- **Privacy & repo hygiene:** Never commit user media or generated artifacts (`work/`, `out/`, `input/` media, `brand/` private assets, `GUIA_RAPIDA.md`, `QUICK_GUIDE.md`, `.env`, `.venv-vision/`, or `.tools/`).

---

## Pull Request Process

1. Fork the repository and create a descriptive branch from `main` (e.g., `feat/subtitle-animations` or `fix/groq-retry`).
2. Keep changes focused and atomic.
3. Run `npm test` and ensure all checks pass locally.
4. Open a Pull Request using the PR template and link any related issue or spec.

Thank you for helping make open-source vertical video creation accessible to everyone!
