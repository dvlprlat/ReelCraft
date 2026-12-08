# Security Policy

## Supported Versions

Security fixes are applied to the latest release on the `main` branch.

| Version | Supported |
| --- | --- |
| `main` (latest) | Yes |
| Older snapshots | No |

## Reporting a Vulnerability

If you discover a security vulnerability in **ReelCraft**, please **do not** open a public GitHub issue.

Instead, report it privately using GitHub Security Advisories:

- [Report a vulnerability privately](https://github.com/dvlprlat/ReelCraft/security/advisories/new)

Please include:
- A clear description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof of concept
- Any suggested remediation, if known

We aim to acknowledge reports within **72 hours** and will keep you informed as we investigate and release a fix.

## Privacy & Telemetry Guarantees

ReelCraft's optional anonymous telemetry (`scripts/telemetry.mjs`) is strictly zero-PII:
- Never sends file paths, scripts, brand assets, prompts, audio/video files, or environment secrets.
- Can be disabled at any time via `npm run telemetry -- off`, `REELCRAFT_TELEMETRY=0`, or `DO_NOT_TRACK=1`.
